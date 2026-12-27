import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { workflowShares, workflows } from "@/lib/db/schema";
import { publishWorkflow } from "@/lib/workflows/published";

/**
 * Publica el borrador como una versión nueva. Es lo que van a correr los
 * disparadores a partir de ahora.
 *
 * Sólo el dueño publica: quien tiene el flujo compartido puede editarlo y
 * correrlo, pero no cambiar lo que corre en producción.
 */
export async function POST(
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
      return NextResponse.json(
        {
          error:
            "Este flujo te lo compartieron: podés editarlo y correrlo, pero publicar lo decide quien es dueño.",
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const note = typeof body.note === "string" ? body.note : undefined;

    const result = await publishWorkflow({
      workflow: {
        id: workflow.id,
        nodes: (workflow.nodes ?? []) as unknown[],
        edges: (workflow.edges ?? []) as unknown[],
        publishedVersionId: workflow.publishedVersionId ?? null,
      },
      userId: session.user.id,
      note,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }
    return NextResponse.json({
      versionId: result.versionId,
      version: result.version,
    });
  } catch (error) {
    console.error("Failed to publish workflow:", error);
    return NextResponse.json(
      { error: "No se pudo publicar. No cambió nada." },
      { status: 500 }
    );
  }
}
