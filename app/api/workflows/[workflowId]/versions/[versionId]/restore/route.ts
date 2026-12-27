import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { workflowShares, workflows } from "@/lib/db/schema";
import { restoreVersionToDraft } from "@/lib/workflows/published";

/**
 * Vuelve una versión anterior al borrador. No la publica: el lienzo queda con
 * esa versión y la persona decide si la publica. Así "volver atrás" nunca
 * cambia en silencio lo que están corriendo los clientes.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string; versionId: string }> }
) {
  try {
    const { workflowId, versionId } = await context.params;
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

    const result = await restoreVersionToDraft({ workflowId, versionId });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      version: result.version,
      message: `La versión ${result.version} quedó en el borrador. Todavía no cambió lo que corre: publicala para que los disparadores la usen.`,
    });
  } catch (error) {
    console.error("Failed to restore version:", error);
    return NextResponse.json(
      { error: "No se pudo volver a esa versión. No cambió nada." },
      { status: 500 }
    );
  }
}
