import { and, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  workflowExecutionLogs,
  workflowExecutions,
  workflows,
  workflowVersions,
} from "@/lib/db/schema";

export async function GET(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Verify workflow ownership
    const workflow = await db.query.workflows.findFirst({
      where: and(
        eq(workflows.id, workflowId),
        eq(workflows.userId, session.user.id)
      ),
    });

    if (!workflow) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404 }
      );
    }

    // Fetch executions
    const executions = await db.query.workflowExecutions.findMany({
      where: eq(workflowExecutions.workflowId, workflowId),
      orderBy: [desc(workflowExecutions.startedAt)],
      limit: 50,
    });

    // Pasos registrados por corrida: una corrida "exitosa" sin pasos es una
    // corrida que no ejecutó nada (workflow sin disparador) y no debe leerse
    // como un éxito.
    const ids = executions.map((e) => e.id);
    const conteo = ids.length
      ? await db
          .select({
            executionId: workflowExecutionLogs.executionId,
          })
          .from(workflowExecutionLogs)
          .where(inArray(workflowExecutionLogs.executionId, ids))
      : [];
    const pasosPorCorrida = new Map<string, number>();
    for (const fila of conteo) {
      pasosPorCorrida.set(
        fila.executionId,
        (pasosPorCorrida.get(fila.executionId) ?? 0) + 1
      );
    }

    // Qué versión está publicada hoy: la pantalla de la corrida lo necesita
    // para decir si lo que se corrió fue el borrador o lo publicado.
    let publishedVersion: number | null = null;
    if (workflow.publishedVersionId) {
      const [version] = await db
        .select({ version: workflowVersions.version })
        .from(workflowVersions)
        .where(eq(workflowVersions.id, workflow.publishedVersionId))
        .limit(1);
      publishedVersion = version?.version ?? null;
    }

    return NextResponse.json({
      executions: executions.map((e) => ({
        ...e,
        pasos: pasosPorCorrida.get(e.id) ?? 0,
      })),
      publishedVersion,
    });
  } catch (error) {
    console.error("Failed to get executions:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to get executions",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Verify workflow ownership
    const workflow = await db.query.workflows.findFirst({
      where: and(
        eq(workflows.id, workflowId),
        eq(workflows.userId, session.user.id)
      ),
    });

    if (!workflow) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404 }
      );
    }

    // Get all execution IDs for this workflow
    const executions = await db.query.workflowExecutions.findMany({
      where: eq(workflowExecutions.workflowId, workflowId),
      columns: { id: true },
    });

    const executionIds = executions.map((e) => e.id);

    // Delete logs first (if there are any executions)
    if (executionIds.length > 0) {
      await db
        .delete(workflowExecutionLogs)
        .where(inArray(workflowExecutionLogs.executionId, executionIds));

      // Then delete the executions
      await db
        .delete(workflowExecutions)
        .where(eq(workflowExecutions.workflowId, workflowId));
    }

    return NextResponse.json({
      success: true,
      deletedCount: executionIds.length,
    });
  } catch (error) {
    console.error("Failed to delete executions:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to delete executions",
      },
      { status: 500 }
    );
  }
}
