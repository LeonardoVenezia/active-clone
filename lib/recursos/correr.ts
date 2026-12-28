import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { workflows } from "@/lib/db/schema";
import type { Publicacion } from "@/lib/recursos/publicacion";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { runGraphFor } from "@/lib/workflows/published";
import {
  needsDatosContext,
  prepareManualRun,
  startWorkflowRun,
} from "@/lib/workflows/start-run";

/**
 * Arrancar el workflow de una página publicada.
 *
 * La corrida se hace con el dueño del workflow, no con quien entra a la
 * página: las credenciales y las conexiones son de la empresa que publicó. Lo
 * que corre es la versión publicada, nunca el borrador que alguien está
 * editando.
 */
export async function iniciarCorridaDePagina(
  publicacion: Publicacion,
  input: Record<string, unknown>
): Promise<
  | { ok: true; executionId: string }
  | { ok: false; status: number; error: string }
> {
  const [flujo] = await db
    .select({
      userId: workflows.userId,
      nodes: workflows.nodes,
      edges: workflows.edges,
      publishedVersionId: workflows.publishedVersionId,
    })
    .from(workflows)
    .where(eq(workflows.id, publicacion.workflowId))
    .limit(1);
  if (!flujo) {
    return {
      ok: false,
      status: 404,
      error: "El workflow de esta página no existe.",
    };
  }
  const graph = await runGraphFor({
    id: publicacion.workflowId,
    nodes: (flujo.nodes ?? []) as unknown[],
    edges: (flujo.edges ?? []) as unknown[],
    publishedVersionId: flujo.publishedVersionId ?? null,
  });
  const prepared = prepareManualRun(graph.nodes as WorkflowNode[], input);
  if (!prepared.ok) {
    return { ok: false, status: prepared.status, error: prepared.error };
  }
  const run = await startWorkflowRun({
    workflowId: publicacion.workflowId,
    nodes: graph.nodes as WorkflowNode[],
    edges: graph.edges as WorkflowEdge[],
    runnerUserId: flujo.userId,
    input: prepared.input,
    ...(needsDatosContext(graph.nodes)
      ? {
          dataOrganizationId: publicacion.organizacionId,
          dataCanDefineFields: false,
        }
      : {}),
    ...(graph.versionId ? { workflowVersionId: graph.versionId } : {}),
    ...(graph.version === null ? {} : { workflowVersion: graph.version }),
  });
  if (!run.ok) {
    return { ok: false, status: run.status, error: run.error };
  }
  return { ok: true, executionId: run.executionId };
}
