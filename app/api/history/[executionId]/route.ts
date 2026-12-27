import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  workflowExecutionLogs,
  workflowExecutions,
  workflowShares,
  workflows,
} from "@/lib/db/schema";
import { redactSensitiveData } from "@/lib/utils/redact";

/**
 * Detalle de una corrida: cada paso con su estado, sus intentos, el dato que
 * falló y el error en lenguaje de negocio. El error técnico completo se manda
 * sólo a quien puede ver el flujo (dueño o alguien con acceso compartido):
 * es el mismo texto que ya ve hoy en el editor.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ executionId: string }> }
) {
  try {
    const { executionId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const [execution] = await db
      .select({
        execution: workflowExecutions,
        workflowName: workflows.name,
        workflowOwnerId: workflows.userId,
      })
      .from(workflowExecutions)
      .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
      .where(eq(workflowExecutions.id, executionId))
      .limit(1);

    if (!execution) {
      return NextResponse.json(
        { error: "Corrida no encontrada." },
        { status: 404 }
      );
    }

    if (execution.workflowOwnerId !== session.user.id) {
      const [share] = await db
        .select({ id: workflowShares.id })
        .from(workflowShares)
        .where(
          and(
            eq(workflowShares.workflowId, execution.execution.workflowId),
            eq(workflowShares.sharedWithUserId, session.user.id)
          )
        )
        .limit(1);
      if (!share) {
        return NextResponse.json(
          { error: "Sin acceso a esta corrida." },
          { status: 403 }
        );
      }
    }

    const logs = await db
      .select()
      .from(workflowExecutionLogs)
      .where(eq(workflowExecutionLogs.executionId, executionId))
      .orderBy(asc(workflowExecutionLogs.startedAt));

    return NextResponse.json({
      run: {
        id: execution.execution.id,
        workflowId: execution.execution.workflowId,
        workflowName: execution.workflowName,
        status: execution.execution.status,
        startedAt: execution.execution.startedAt.toISOString(),
        completedAt: execution.execution.completedAt?.toISOString() ?? null,
        duration: execution.execution.duration,
        error: execution.execution.error,
        triggerKind: execution.execution.triggerKind,
        workflowVersion: execution.execution.workflowVersion,
        retryOfExecutionId: execution.execution.retryOfExecutionId,
        retryFromNodeId: execution.execution.retryFromNodeId,
        failure: execution.execution.failure ?? null,
      },
      steps: logs.map((log) => ({
        id: log.id,
        nodeId: log.nodeId,
        nodeName: log.nodeName,
        nodeType: log.nodeType,
        status: log.status,
        attempts: log.attempts,
        startedAt: log.startedAt.toISOString(),
        completedAt: log.completedAt?.toISOString() ?? null,
        duration: log.duration,
        error: log.error,
        failure: log.failure ?? null,
        warnings: log.warnings ?? null,
        input: redactSensitiveData(log.input),
        output: redactSensitiveData(log.output),
      })),
    });
  } catch (error) {
    console.error("Failed to load run detail:", error);
    return NextResponse.json(
      { error: "No pudimos cargar la corrida." },
      { status: 500 }
    );
  }
}
