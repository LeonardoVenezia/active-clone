import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { canRunWithCompanyVariables } from "@/lib/company/run-policy";
import { companyVariableKeys } from "@/lib/company-variables";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { datosEnabled } from "@/lib/datos/core";
import { canDefineDatosFields } from "@/lib/datos/frontend";
import { pgDatosRepo } from "@/lib/datos/repo";
import { db } from "@/lib/db";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { type Workflow, workflows } from "@/lib/db/schema";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import {
  needsDatosContext,
  prepareManualRun,
  startWorkflowRun,
} from "@/lib/workflows/start-run";
import type {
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

async function scopedWorkflow(workflowId: string, organizationId: string) {
  const [row] = await db
    .select({
      id: workflows.id,
      name: workflows.name,
      nodes: workflows.nodes,
      edges: workflows.edges,
      ownerId: workflows.userId,
      updatedAt: workflows.updatedAt,
    })
    .from(workflows)
    .innerJoin(
      managementWorkflowScopes,
      eq(managementWorkflowScopes.workflowId, workflows.id)
    )
    .where(
      and(
        eq(workflows.id, workflowId),
        eq(managementWorkflowScopes.organizationId, organizationId)
      )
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
        "Las variables de empresa todavía no están habilitadas para ejecutar este workflow.",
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
      error: "Datos no está disponible para este workflow todavía.",
    };
  }
  return {
    ok: true,
    organizationId,
    canDefineFields: canDefineDatosFields(memberRole),
  };
}

export function mcpContext(
  userId: string,
  organizationId: string,
  memberRole: string
): McpContext {
  return {
    organizacionId: organizationId,
    usuarioId: userId,
    repo: pgDatosRepo,
    datosHabilitado: datosEnabled(),
    workflows: {
      async listar(): Promise<WorkflowSummary[]> {
        const rows = await db
          .select({
            id: workflows.id,
            nombre: workflows.name,
            actualizado: workflows.updatedAt,
          })
          .from(workflows)
          .innerJoin(
            managementWorkflowScopes,
            eq(managementWorkflowScopes.workflowId, workflows.id)
          )
          .where(eq(managementWorkflowScopes.organizationId, organizationId))
          .orderBy(desc(workflows.updatedAt))
          .limit(LIST_LIMIT);
        return rows.map((row) => ({
          id: row.id,
          nombre: row.nombre,
          actualizado: row.actualizado.toISOString(),
        }));
      },
      async obtener(id: string): Promise<WorkflowDetail | null> {
        const row = await scopedWorkflow(id, organizationId);
        if (!row) {
          return null;
        }
        return {
          id: row.id,
          nombre: row.name,
          actualizado: row.updatedAt.toISOString(),
          nodos: row.nodes,
          aristas: row.edges,
        };
      },
      async guardarNodos(id: string, nodos: unknown[]) {
        const row = await scopedWorkflow(id, organizationId);
        if (!row) {
          return {
            ok: false as const,
            error: `No existe el workflow "${id}" en esta empresa.`,
          };
        }
        await db
          .update(workflows)
          .set({ nodes: nodos as Workflow["nodes"], updatedAt: new Date() })
          .where(eq(workflows.id, id));
        return { ok: true as const };
      },
      async ejecutar(request: RunRequest): Promise<RunOutcome> {
        const row = await scopedWorkflow(request.workflowId, organizationId);
        if (!row) {
          return { ok: false, error: "Ese workflow no es de esta empresa." };
        }
        const nodes = row.nodes as WorkflowNode[];
        const company = companyScopeFor(row, organizationId);
        if (!company.ok) {
          return { ok: false, error: company.error };
        }
        const datos = datosScopeFor(nodes, organizationId, memberRole);
        if (!datos.ok) {
          return { ok: false, error: datos.error };
        }
        const validation = await validateWorkflowIntegrations(
          nodes,
          row.ownerId
        );
        if (!validation.valid) {
          return {
            ok: false,
            error:
              "El workflow referencia integraciones que ya no existen: revisalo en el editor.",
          };
        }
        const prepared = prepareManualRun(nodes, request.input);
        if (!prepared.ok) {
          return { ok: false, error: prepared.error };
        }
        const run = await startWorkflowRun({
          workflowId: row.id,
          nodes,
          edges: row.edges as WorkflowEdge[],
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
