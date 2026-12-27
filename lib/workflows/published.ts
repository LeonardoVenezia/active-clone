/**
 * Borrador contra publicado: acceso a datos y acciones.
 *
 * Publicar copia el borrador a una versión nueva. Correr usa la versión
 * publicada. Volver atrás copia una versión al borrador; publicarla es un
 * paso aparte.
 */
import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { users, workflows, workflowVersions } from "@/lib/db/schema";
import {
  graphForRun,
  hasUnpublishedChanges,
  nextVersion,
  type PublishedSnapshot,
  publishProblems,
  type RunGraph,
} from "@/lib/workflows/published-graph";

type WorkflowRow = {
  id: string;
  nodes: unknown[];
  edges: unknown[];
  publishedVersionId: string | null;
};

/** La versión publicada de un flujo, si tiene una. */
export async function publishedSnapshot(
  workflowId: string,
  versionId: string | null
): Promise<PublishedSnapshot | null> {
  if (!versionId) {
    return null;
  }
  const [row] = await db
    .select()
    .from(workflowVersions)
    .where(
      and(
        eq(workflowVersions.workflowId, workflowId),
        eq(workflowVersions.id, versionId)
      )
    )
    .limit(1);
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    version: row.version,
    nodes: row.nodes ?? [],
    edges: row.edges ?? [],
    publishedAt: row.publishedAt,
  };
}

/**
 * El grafo que tiene que correr este flujo. Es el único lugar donde se decide
 * borrador contra publicado: todos los caminos de ejecución pasan por acá.
 */
export async function runGraphFor(workflow: WorkflowRow): Promise<RunGraph> {
  const published = await publishedSnapshot(
    workflow.id,
    workflow.publishedVersionId
  );
  return graphForRun(workflow, published);
}

export type PublishResult =
  | { ok: true; versionId: string; version: number }
  | { ok: false; status: 400 | 409; error: string };

/** Publica el borrador actual como una versión nueva. */
export async function publishWorkflow(params: {
  workflow: WorkflowRow;
  userId: string;
  note?: string;
}): Promise<PublishResult> {
  const { workflow, userId, note } = params;
  const problems = publishProblems(workflow.nodes ?? []);
  if (problems.length > 0) {
    return { ok: false, status: 400, error: problems.join(" ") };
  }

  const existing = await db
    .select({ version: workflowVersions.version })
    .from(workflowVersions)
    .where(eq(workflowVersions.workflowId, workflow.id));
  const version = nextVersion(existing.map((fila) => fila.version));

  const [row] = await db
    .insert(workflowVersions)
    .values({
      workflowId: workflow.id,
      version,
      nodes: workflow.nodes ?? [],
      edges: workflow.edges ?? [],
      note: note?.trim() ? note.trim() : undefined,
      publishedByUserId: userId,
    })
    .returning();

  await db
    .update(workflows)
    .set({ publishedVersionId: row.id, publishedAt: new Date() })
    .where(eq(workflows.id, workflow.id));

  return { ok: true, versionId: row.id, version };
}

/** Copia una versión al borrador. No publica: eso lo decide la persona. */
export async function restoreVersionToDraft(params: {
  workflowId: string;
  versionId: string;
}): Promise<{ ok: true; version: number } | { ok: false; error: string }> {
  const [row] = await db
    .select()
    .from(workflowVersions)
    .where(
      and(
        eq(workflowVersions.workflowId, params.workflowId),
        eq(workflowVersions.id, params.versionId)
      )
    )
    .limit(1);
  if (!row) {
    return { ok: false, error: "Esa versión no existe en este flujo." };
  }
  await db
    .update(workflows)
    .set({ nodes: row.nodes, edges: row.edges, updatedAt: new Date() })
    .where(eq(workflows.id, params.workflowId));
  return { ok: true, version: row.version };
}

export type VersionListItem = {
  id: string;
  version: number;
  publishedAt: string;
  publishedBy: string | null;
  note: string | null;
  isPublished: boolean;
};

/** Historial de versiones de un flujo, de la más nueva a la más vieja. */
export async function versionsFor(workflow: WorkflowRow): Promise<{
  versions: VersionListItem[];
  hasChanges: boolean;
  publishedVersion: number | null;
}> {
  const rows = await db
    .select({
      id: workflowVersions.id,
      version: workflowVersions.version,
      publishedAt: workflowVersions.publishedAt,
      note: workflowVersions.note,
      publishedByUserId: workflowVersions.publishedByUserId,
    })
    .from(workflowVersions)
    .where(eq(workflowVersions.workflowId, workflow.id))
    .orderBy(desc(workflowVersions.version));

  const published = await publishedSnapshot(
    workflow.id,
    workflow.publishedVersionId
  );

  const publisherIds = [
    ...new Set(rows.map((row) => row.publishedByUserId).filter(Boolean)),
  ] as string[];
  const names = new Map<string, string>();
  if (publisherIds.length > 0) {
    const people = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(inArray(users.id, publisherIds));
    for (const person of people) {
      names.set(person.id, person.name || person.email || "");
    }
  }

  return {
    versions: rows.map((row) => ({
      id: row.id,
      version: row.version,
      publishedAt: row.publishedAt.toISOString(),
      publishedBy: row.publishedByUserId
        ? (names.get(row.publishedByUserId) ?? null)
        : null,
      note: row.note,
      isPublished: row.id === workflow.publishedVersionId,
    })),
    hasChanges: hasUnpublishedChanges(
      { nodes: workflow.nodes ?? [], edges: workflow.edges ?? [] },
      published
    ),
    publishedVersion: published?.version ?? null,
  };
}
