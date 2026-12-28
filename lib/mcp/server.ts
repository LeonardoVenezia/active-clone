import "server-only";

import { and, count, desc, eq, inArray } from "drizzle-orm";
import { canRunWithCompanyVariables } from "@/lib/company/run-policy";
import { companyVariableKeys } from "@/lib/company-variables";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { datosEnabled } from "@/lib/datos/core";
import { canDefineDatosFields } from "@/lib/datos/frontend";
import { pgDatosRepo } from "@/lib/datos/repo";
import { db } from "@/lib/db";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import {
  type Workflow,
  workflowExecutionLogs,
  workflowExecutions,
  workflowShares,
  workflows,
} from "@/lib/db/schema";
import { actualizarFrontend } from "@/lib/recursos/frontends";
import { coleccionDeNodo } from "@/lib/recursos/resolver";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { runGraphFor } from "@/lib/workflows/published";
import {
  needsDatosContext,
  prepareManualRun,
  startWorkflowRun,
} from "@/lib/workflows/start-run";
import type {
  ExecutionDetail,
  ExecutionStep,
  ExecutionSummary,
  HistoryPage,
  McpContext,
  RunOutcome,
  RunRequest,
  WorkflowDetail,
  WorkflowSummary,
} from "./tools";

/**
 * Contexto real de la superficie MCP: repositorio de Datos, workflows de la
 * empresa y arranque de corridas.
 *
 * Alcance: un workflow entra sólo si está asignado a la empresa
 * (management_workflow_scopes), la misma regla que usa el panel. Las reglas de
 * corrida son las mismas que las del botón Ejecutar (lib/workflows/start-run);
 * lo único que cambia es quién autoriza: acá la empresa del workflow, en la
 * ruta la sesión con dueño o compartido.
 */

const LIST_LIMIT = 100;
/** Pasos que se devuelven por corrida; el total va aparte. */
const PASOS_LIMIT = 50;

const ms = (duration: string | null): number | null => {
  const value = Number(duration);
  return Number.isFinite(value) ? value : null;
};

async function scopedWorkflow(workflowId: string, projectId: string) {
  const [row] = await db
    .select({
      id: workflows.id,
      name: workflows.name,
      nodes: workflows.nodes,
      edges: workflows.edges,
      ownerId: workflows.userId,
      updatedAt: workflows.updatedAt,
      active: workflows.active,
    })
    .from(workflows)
    .where(
      and(eq(workflows.id, workflowId), eq(workflows.projectId, projectId))
    )
    .limit(1);
  return row ?? null;
}

/** Variables de empresa: el mismo candado cerrado que la ruta de ejecución. */
function companyScopeFor(
  row: { id: string; ownerId: string; nodes: unknown },
  organizationId: string
):
  | { ok: true; scope?: { userId: string; organizationId: string } }
  | { ok: false; error: string } {
  if (companyVariableKeys(row.nodes).length === 0) {
    return { ok: true };
  }
  const allowed = canRunWithCompanyVariables({
    userId: row.ownerId,
    organizationId,
    workflowId: row.id,
  });
  if (!allowed) {
    return {
      ok: false,
      error:
        "Este workflow usa variables de empresa y todavía no están habilitadas para ejecutar. Las habilita quien administra active-clone en Vercel, proyecto active-clone, Settings, Environment Variables (COMPANY_VARIABLES_RUNTIME_ENABLED=1) y volver a desplegar; los valores los carga el dueño o un admin en la app, Empresa, Variables.",
    };
  }
  return { ok: true, scope: { userId: row.ownerId, organizationId } };
}

/** Contexto de Datos de la corrida: la empresa del workflow y el rol de quien corre. */
function datosScopeFor(
  nodes: unknown[],
  organizationId: string,
  memberRole: string
):
  | { ok: true; organizationId?: string; canDefineFields: boolean }
  | { ok: false; error: string } {
  if (!needsDatosContext(nodes)) {
    return { ok: true, canDefineFields: false };
  }
  if (!datosEnabled()) {
    return {
      ok: false,
      error:
        "Este workflow usa Datos y el almacenamiento de datos está apagado en esta instalación, así que la corrida no puede guardar ni leer nada. Lo prende quien administra active-clone en Vercel, proyecto active-clone, Settings, Environment Variables: DATOS_STORAGE_ENABLED=1, y volver a desplegar. Mientras tanto el workflow se puede editar y publicar igual.",
    };
  }
  return {
    ok: true,
    organizationId,
    canDefineFields: canDefineDatosFields(memberRole),
  };
}

/**
 * Todo lo que tiene que estar en orden antes de arrancar una corrida desde
 * MCP: empresa, Datos, integraciones del dueño y entrada del paso manual.
 */
async function compuertasDeEjecucion(params: {
  nodes: WorkflowNode[];
  row: Parameters<typeof companyScopeFor>[0];
  organizationId: string;
  memberRole: Parameters<typeof datosScopeFor>[2];
  input: Parameters<typeof prepareManualRun>[1];
}): Promise<
  | { ok: false; error: string }
  | {
      ok: true;
      company: {
        scope: { userId: string; organizationId: string } | undefined;
      };
      datos: { organizationId: string | undefined; canDefineFields: boolean };
      prepared: { input: Record<string, unknown> };
    }
> {
  const { nodes, row, organizationId, memberRole, input } = params;
  const company = companyScopeFor(row, organizationId);
  if (!company.ok) {
    return { ok: false, error: company.error };
  }
  const datos = datosScopeFor(nodes, organizationId, memberRole);
  if (!datos.ok) {
    return { ok: false, error: datos.error };
  }
  const validation = await validateWorkflowIntegrations(nodes, row.ownerId);
  if (!validation.valid) {
    return {
      ok: false,
      error:
        "El workflow referencia integraciones que ya no existen: revisalo en el editor.",
    };
  }
  const prepared = prepareManualRun(nodes, input);
  if (!prepared.ok) {
    return { ok: false, error: prepared.error };
  }
  return {
    ok: true,
    company: { scope: company.scope },
    datos: {
      organizationId: datos.organizationId,
      canDefineFields: datos.canDefineFields,
    },
    prepared: { input: prepared.input },
  };
}

export function mcpContext({
  userId,
  organizationId,
  memberRole,
  scopes = [],
  projectId = organizationId,
}: {
  userId: string;
  organizationId: string;
  memberRole: string;
  scopes?: string[];
  projectId?: string;
}): McpContext {
  return {
    organizacionId: organizationId,
    proyectoId: projectId,
    usuarioId: userId,
    permisos: { alcances: scopes },
    repo: pgDatosRepo,
    // El resolver real: id válido de la empresa manda, si no se usa el nombre.
    baseCollection: async (baseId, organizationId) =>
      coleccionDeNodo({ baseId }, organizationId),
    frontendUpdate: async (frontendId, body, organizationId) =>
      actualizarFrontend(frontendId, body, { organizationId }),
    datosHabilitado: datosEnabled(),
    workflows: {
      async listar(): Promise<WorkflowSummary[]> {
        const rows = await db
          .select({
            id: workflows.id,
            nombre: workflows.name,
            actualizado: workflows.updatedAt,
            activo: workflows.active,
          })
          .from(workflows)
          .where(eq(workflows.projectId, projectId))
          .orderBy(desc(workflows.updatedAt))
          .limit(LIST_LIMIT);
        return rows.map((row) => ({
          id: row.id,
          nombre: row.nombre,
          actualizado: row.actualizado.toISOString(),
          activo: row.activo,
        }));
      },
      async obtener(id: string): Promise<WorkflowDetail | null> {
        const row = await scopedWorkflow(id, projectId);
        if (!row) {
          return null;
        }
        return {
          id: row.id,
          nombre: row.name,
          actualizado: row.updatedAt.toISOString(),
          activo: row.active,
          nodos: row.nodes,
          aristas: row.edges,
        };
      },
      async guardarNodos(id: string, nodos: unknown[]) {
        const row = await scopedWorkflow(id, projectId);
        if (!row) {
          return {
            ok: false as const,
            error: `No existe el workflow "${id}" en este proyecto.`,
          };
        }
        await db
          .update(workflows)
          .set({ nodes: nodos as Workflow["nodes"], updatedAt: new Date() })
          .where(eq(workflows.id, id));
        return { ok: true as const };
      },
      async crear(request: {
        nombre: string;
        nodos: unknown[];
        aristas: unknown[];
      }) {
        try {
          const id = await db.transaction(async (tx) => {
            const [created] = await tx
              .insert(workflows)
              .values({
                name: request.nombre,
                nodes: request.nodos as Workflow["nodes"],
                edges: request.aristas as Workflow["edges"],
                userId,
                projectId,
              })
              .returning({ id: workflows.id });
            if (!created) {
              throw new Error("insert sin fila");
            }
            await tx.insert(managementWorkflowScopes).values({
              workflowId: created.id,
              organizationId,
              assignedBy: userId,
            });
            return created.id;
          });
          return { ok: true as const, id };
        } catch (cause) {
          return {
            ok: false as const,
            error: `No se pudo crear el workflow: ${cause instanceof Error ? cause.message : "error desconocido"}.`,
          };
        }
      },
      async borrar(workflowId: string, confirmar: boolean) {
        const row = await scopedWorkflow(workflowId, projectId);
        if (!row) {
          return {
            ok: false as const,
            error: `No existe el workflow "${workflowId}" en este proyecto.`,
          };
        }
        if (row.active) {
          return {
            ok: false as const,
            activo: true,
            error: "El workflow está activo.",
          };
        }
        const [total] = await db
          .select({ n: count() })
          .from(workflowExecutions)
          .where(eq(workflowExecutions.workflowId, workflowId));
        const corridas = Number(total?.n ?? 0);
        if (corridas > 0 && !confirmar) {
          return {
            ok: false as const,
            corridas,
            error: "El workflow tiene corridas guardadas.",
          };
        }
        await db.transaction(async (tx) => {
          const ejecuciones = await tx
            .select({ id: workflowExecutions.id })
            .from(workflowExecutions)
            .where(eq(workflowExecutions.workflowId, workflowId));
          if (ejecuciones.length > 0) {
            await tx.delete(workflowExecutionLogs).where(
              inArray(
                workflowExecutionLogs.executionId,
                ejecuciones.map((e) => e.id)
              )
            );
          }
          await tx
            .delete(workflowExecutions)
            .where(eq(workflowExecutions.workflowId, workflowId));
          await tx
            .delete(workflowShares)
            .where(eq(workflowShares.workflowId, workflowId));
          await tx
            .delete(managementWorkflowScopes)
            .where(eq(managementWorkflowScopes.workflowId, workflowId));
          await tx.delete(workflows).where(eq(workflows.id, workflowId));
        });
        return { ok: true as const, corridas };
      },
      async guardar(
        workflowId: string,
        request: { nodos: unknown[]; aristas: unknown[] }
      ) {
        const row = await scopedWorkflow(workflowId, projectId);
        if (!row) {
          return {
            ok: false as const,
            error: `No existe el workflow "${workflowId}" en este proyecto.`,
          };
        }
        await db
          .update(workflows)
          .set({
            nodes: request.nodos as Workflow["nodes"],
            edges: request.aristas as Workflow["edges"],
            updatedAt: new Date(),
          })
          .where(eq(workflows.id, workflowId));
        return { ok: true as const };
      },
      async historial(request: {
        workflowId: string;
        limite: number;
      }): Promise<HistoryPage> {
        const row = await scopedWorkflow(request.workflowId, projectId);
        if (!row) {
          return { total: 0, ejecuciones: [] };
        }
        const [total] = await db
          .select({ n: count() })
          .from(workflowExecutions)
          .where(eq(workflowExecutions.workflowId, row.id));
        const rows = await db
          .select({
            id: workflowExecutions.id,
            status: workflowExecutions.status,
            input: workflowExecutions.input,
            output: workflowExecutions.output,
            error: workflowExecutions.error,
            startedAt: workflowExecutions.startedAt,
            completedAt: workflowExecutions.completedAt,
            duration: workflowExecutions.duration,
          })
          .from(workflowExecutions)
          .where(eq(workflowExecutions.workflowId, row.id))
          .orderBy(desc(workflowExecutions.startedAt))
          .limit(request.limite);
        return {
          total: Number(total?.n ?? 0),
          ejecuciones: rows.map((r) => ({
            ejecucionId: r.id,
            estado: r.status,
            inicio: r.startedAt.toISOString(),
            fin: r.completedAt ? r.completedAt.toISOString() : null,
            duracionMs: ms(r.duration),
            entrada: r.input,
            salida: r.output,
            error: r.error,
          })),
        };
      },
      async ejecucion(
        workflowId: string,
        ejecucionId: string
      ): Promise<ExecutionDetail | null> {
        const row = await scopedWorkflow(workflowId, projectId);
        if (!row) {
          return null;
        }
        const [execution] = await db
          .select({
            id: workflowExecutions.id,
            status: workflowExecutions.status,
            input: workflowExecutions.input,
            output: workflowExecutions.output,
            error: workflowExecutions.error,
            startedAt: workflowExecutions.startedAt,
            completedAt: workflowExecutions.completedAt,
            duration: workflowExecutions.duration,
          })
          .from(workflowExecutions)
          .where(
            and(
              eq(workflowExecutions.id, ejecucionId),
              eq(workflowExecutions.workflowId, row.id)
            )
          )
          .limit(1);
        if (!execution) {
          return null;
        }
        const [totalPasos] = await db
          .select({ n: count() })
          .from(workflowExecutionLogs)
          .where(eq(workflowExecutionLogs.executionId, execution.id));
        const logs = await db
          .select({
            nodo: workflowExecutionLogs.nodeName,
            tipo: workflowExecutionLogs.nodeType,
            estado: workflowExecutionLogs.status,
            inicio: workflowExecutionLogs.timestamp,
            duration: workflowExecutionLogs.duration,
            error: workflowExecutionLogs.error,
          })
          .from(workflowExecutionLogs)
          .where(eq(workflowExecutionLogs.executionId, execution.id))
          .orderBy(workflowExecutionLogs.timestamp)
          .limit(PASOS_LIMIT);
        const pasos: ExecutionStep[] = logs.map((l) => ({
          nodo: l.nodo,
          tipo: l.tipo,
          estado: l.estado,
          inicio: l.inicio.toISOString(),
          duracionMs: ms(l.duration),
          error: l.error,
        }));
        const ejecucion: ExecutionSummary = {
          ejecucionId: execution.id,
          estado: execution.status,
          inicio: execution.startedAt.toISOString(),
          fin: execution.completedAt
            ? execution.completedAt.toISOString()
            : null,
          duracionMs: ms(execution.duration),
          entrada: execution.input,
          salida: execution.output,
          error: execution.error,
        };
        return { ejecucion, pasos, totalPasos: Number(totalPasos?.n ?? 0) };
      },
      async ejecutar(request: RunRequest): Promise<RunOutcome> {
        const row = await scopedWorkflow(request.workflowId, projectId);
        if (!row) {
          return { ok: false, error: "Ese workflow no es de esta empresa." };
        }
        // Corre la versión publicada; sin versión publicada, el borrador.
        const graph = await runGraphFor({
          id: row.id,
          nodes: (row.nodes ?? []) as unknown[],
          edges: (row.edges ?? []) as unknown[],
          publishedVersionId:
            (row as { publishedVersionId?: string | null })
              .publishedVersionId ?? null,
        });
        const nodes = graph.nodes as WorkflowNode[];
        const compuerta = await compuertasDeEjecucion({
          nodes,
          row,
          organizationId,
          memberRole,
          input: request.input,
        });
        if (!compuerta.ok) {
          return { ok: false, error: compuerta.error };
        }
        const { company, datos, prepared } = compuerta;
        const run = await startWorkflowRun({
          workflowId: row.id,
          nodes,
          edges: graph.edges as WorkflowEdge[],
          ...(graph.versionId ? { workflowVersionId: graph.versionId } : {}),
          ...(graph.version == null ? {} : { workflowVersion: graph.version }),
          runnerUserId: userId,
          input: prepared.input,
          companyScope: company.scope,
          dataOrganizationId: datos.organizationId,
          dataCanDefineFields: datos.canDefineFields,
        });
        return run.ok
          ? { ok: true, ejecucionId: run.executionId }
          : { ok: false, error: run.error };
      },
    },
  };
}
