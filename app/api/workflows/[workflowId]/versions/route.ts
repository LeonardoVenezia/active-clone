import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { workflowShares, workflows } from "@/lib/db/schema";
import { versionsFor } from "@/lib/workflows/published";

/** Historial de versiones del flujo, con cuál está publicada y si hay cambios. */
export async function GET(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const workflow = await db.query.workflows.findFirst({
      where: eq(workflows.id, workflowId),
    });
    if (!workflow) {
      return NextResponse.json(
        { error: "Flujo no encontrado." },
        { status: 404 }
      );
    }
    if (workflow.userId !== session.user.id) {
      const [share] = await db
        .select({ id: workflowShares.id })
        .from(workflowShares)
        .where(
          and(
            eq(workflowShares.workflowId, workflowId),
            eq(workflowShares.sharedWithUserId, session.user.id)
          )
        )
        .limit(1);
      if (!share) {
        return NextResponse.json(
          { error: "Sin acceso a este flujo." },
          { status: 403 }
        );
      }
    }

    const result = await versionsFor({
      id: workflow.id,
      nodes: (workflow.nodes ?? []) as unknown[],
      edges: (workflow.edges ?? []) as unknown[],
      publishedVersionId: workflow.publishedVersionId ?? null,
    });

    return NextResponse.json({
      ...result,
      canPublish: workflow.userId === session.user.id,
    });
  } catch (error) {
    console.error("Failed to load versions:", error);
    return NextResponse.json(
      { error: "No pudimos cargar las versiones." },
      { status: 500 }
    );
  }
}
