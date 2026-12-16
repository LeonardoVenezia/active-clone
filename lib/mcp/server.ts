import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { datosEnabled } from "@/lib/datos/core";
import { pgDatosRepo } from "@/lib/datos/repo";
import { db } from "@/lib/db";
import { type Workflow, workflows } from "@/lib/db/schema";
import type { McpContext, WorkflowDetail, WorkflowSummary } from "./tools";

/**
 * Contexto real de la superficie MCP: repositorio de Datos y workflows de la
 * empresa. Un workflow entra en el alcance MCP sólo si está asignado a la
 * empresa (management_workflow_scopes), la misma regla que usa el panel.
 */

const LIST_LIMIT = 100;

async function scopedWorkflow(workflowId: string, organizationId: string) {
  const [row] = await db
    .select({
      id: workflows.id,
      name: workflows.name,
      nodes: workflows.nodes,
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

export function mcpContext(userId: string, organizationId: string): McpContext {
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
        return rows.map((r) => ({
          id: r.id,
          nombre: r.nombre,
          actualizado: r.actualizado.toISOString(),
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
    },
  };
}
