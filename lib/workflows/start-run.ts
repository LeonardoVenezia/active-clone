import "server-only";

import { eq } from "drizzle-orm";
import { start } from "workflow/api";
import { withRunSlot } from "@/lib/billing/entitlements";
import { db } from "@/lib/db";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { workflowExecutions, workflows } from "@/lib/db/schema";
import {
  MANUAL_INPUT_MAX_VALUE,
  manualInputConfigProblems,
  manualInputFields,
  prepareInput,
} from "@/lib/manual-input";
import { coleccionDeNodo } from "@/lib/recursos/resolver";
import { executeWorkflow } from "@/lib/workflow-executor.workflow";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";

/**
 * Arranque de una corrida, compartido por la ruta del editor
 * (/api/workflow/[id]/execute) y por la herramienta MCP `workflow_ejecutar`.
 *
 * Acá vive SÓLO la cola común: las reglas del disparador Manual, el registro
 * de la ejecución y el disparo del motor. Las autorizaciones NO se comparten
 * porque son distintas por diseño: la ruta decide con la sesión (dueño o
 * compartido), MCP decide con la empresa a la que está asignado el workflow.
 * Cada una resuelve sus datos y después llama a esto.
 */

/** Pasos que leen o escriben Datos: si están, la corrida necesita el contexto de la empresa. */
const DATOS_ACTION_TYPES = [
  "Datos",
  "Comparar Stock",
  "Conciliar Pagos",
  "Revisar Envíos",
  "Alertas de Stock",
  "Preparar Avisos",
  "Preparar Respuestas",
] as const;

export function needsDatosContext(nodes: unknown): boolean {
  if (!Array.isArray(nodes)) {
    return false;
  }
  return nodes.some((node) => {
    const actionType = (
      node as { data?: { config?: { actionType?: unknown } } }
    ).data?.config?.actionType;
    return (DATOS_ACTION_TYPES as readonly unknown[]).includes(actionType);
  });
}

export type StartRunInput = {
  workflowId: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  /** Usuario que queda como dueño de la ejecución (el que corre). */
  runnerUserId: string;
  input: Record<string, unknown>;
  companyScope?: { userId: string; organizationId: string };
  dataOrganizationId?: string;
  dataCanDefineFields?: boolean;
  /** Cómo arrancó: manual (botón/agente), webhook, horario, integración o reintento. */
  triggerKind?: string;
  /** Reintento desde un paso: corrida original y paso por el que arranca. */
  retryOfExecutionId?: string;
  retryFromNodeId?: string;
  /** Versión publicada que corre (null = borrador). */
  workflowVersionId?: string;
  workflowVersion?: number;
  /** Salidas guardadas de los pasos que ya salieron bien (sólo en un reintento). */
  resume?: {
    fromNodeId: string;
    priorOutputs: Record<string, { label: string; data: unknown }>;
  };
};

export type RunRefusal = {
  ok: false;
  status: 400 | 403 | 409 | 500;
  error: string;
  extra?: Record<string, unknown>;
};

export type ManualRunPreparation =
  | { ok: true; input: Record<string, unknown> }
  | RunRefusal;

/**
 * Reglas del disparador Manual: si pide datos, sólo se aceptan las claves
 * declaradas y ninguna obligatoria puede faltar. Las mismas reglas para el
 * botón Ejecutar y para un agente.
 */
export function prepareManualRun(
  nodes: WorkflowNode[],
  input: Record<string, unknown>
): ManualRunPreparation {
  if (manualInputConfigProblems(nodes as never).length > 0) {
    return {
      ok: false,
      status: 400,
      error:
        "El disparador Manual tiene mal definidos los datos que pide (inputFields). No se ejecutó nada: corregilo desde el chat o el panel del disparador.",
      extra: { invalidInputFields: true },
    };
  }
  const asked = manualInputFields(nodes as never);
  if (asked.length === 0) {
    return { ok: true, input };
  }
  const prepared = prepareInput(asked, input);
  if (prepared.missing.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Falta completar: ${prepared.missing.join(", ")}`,
      extra: { missingInput: prepared.missing },
    };
  }
  if (prepared.tooLong.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Demasiado largo (máximo ${MANUAL_INPUT_MAX_VALUE} caracteres): ${prepared.tooLong.join(", ")}`,
      extra: { tooLongInput: prepared.tooLong },
    };
  }
  return { ok: true, input: prepared.input };
}

/**
 * Un nodo Datos puede referenciar su base por id (baseId). La base se resuelve
 * acá, antes de arrancar, y el paso recibe la colección ya resuelta: el archivo
 * de workflow no importa nada de la base ni de Node. Sin baseId, el nombre que
 * el nodo ya tenía manda como siempre.
 */
async function conBasesResueltas(
  nodes: WorkflowNode[],
  organizationId?: string
): Promise<WorkflowNode[]> {
  if (!organizationId) {
    return nodes;
  }
  const hayBase = nodes.some(
    (n) => typeof n?.data?.config?.baseId === "string"
  );
  if (!hayBase) {
    return nodes;
  }
  const resueltos: WorkflowNode[] = [];
  for (const node of nodes) {
    const config = node?.data?.config;
    if (typeof config?.baseId === "string") {
      const coleccion = await coleccionDeNodo(config, organizationId);
      if (coleccion) {
        resueltos.push({
          ...node,
          data: { ...node.data, config: { ...config, collection: coleccion } },
        });
        continue;
      }
    }
    resueltos.push(node);
  }
  return resueltos;
}

/** Dueño del flujo: contra él se validan las conexiones que el flujo referencia. */
async function workflowOwner(workflowId: string): Promise<string | null> {
  const [row] = await db
    .select({ userId: workflows.userId })
    .from(workflows)
    .where(eq(workflows.id, workflowId));
  return row?.userId ?? null;
}

/** Crea la ejecución y dispara el motor en segundo plano. */
export async function startWorkflowRun(
  request: StartRunInput
): Promise<{ ok: true; executionId: string } | RunRefusal> {
  // Las conexiones se piden por id en tiempo de corrida (lib/credential-fetcher.ts),
  // así que antes de arrancar cada integrationId tiene que ser del dueño del flujo:
  // si no, una corrida podría usar las credenciales de otra persona.
  const nodes = await conBasesResueltas(
    request.nodes,
    request.dataOrganizationId
  );
  const owner = await workflowOwner(request.workflowId);
  if (owner) {
    const validation = await validateWorkflowIntegrations(nodes, owner);
    if (!validation.valid) {
      return {
        ok: false,
        status: 403,
        error:
          "El flujo usa una conexión que no es de su dueño. No se ejecutó nada: reconectá ese paso.",
      };
    }
  }
  // El plan de la empresa decide si entra otra corrida este mes. El chequeo y
  // el alta de la ejecución van en la misma transacción con lock por empresa:
  // dos pedidos simultáneos en el límite no pasan los dos.
  const slot = await withRunSlot(request.workflowId, async (tx) => {
    const [row] = await tx
      .insert(workflowExecutions)
      .values({
        workflowId: request.workflowId,
        userId: request.runnerUserId,
        status: "running",
        input: request.input,
        triggerKind: request.triggerKind ?? "manual",
        ...(request.retryOfExecutionId
          ? { retryOfExecutionId: request.retryOfExecutionId }
          : {}),
        ...(request.retryFromNodeId
          ? { retryFromNodeId: request.retryFromNodeId }
          : {}),
      })
      .returning();
    return row;
  });
  if (!slot.ok) {
    return { ok: false, status: 409, error: slot.error };
  }
  const execution = slot.value;
  try {
    start(executeWorkflow, [
      {
        nodes,
        edges: request.edges,
        triggerInput: request.input,
        executionId: execution.id,
        workflowId: request.workflowId,
        userId: request.companyScope?.userId,
        organizationId: request.companyScope?.organizationId,
        dataOrganizationId: request.dataOrganizationId,
        dataCanDefineFields: request.dataCanDefineFields,
        ...(request.resume ? { resume: request.resume } : {}),
        ...(request.workflowVersionId
          ? { workflowVersionId: request.workflowVersionId }
          : {}),
        ...(request.workflowVersion === undefined
          ? {}
          : { workflowVersion: request.workflowVersion }),
      },
    ]);
    return { ok: true, executionId: execution.id };
  } catch (error) {
    await db
      .update(workflowExecutions)
      .set({
        status: "error",
        error: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      })
      .where(eq(workflowExecutions.id, execution.id));
    return {
      ok: false,
      status: 500,
      error: error instanceof Error ? error.message : "No se pudo iniciar.",
    };
  }
}
