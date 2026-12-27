import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { canRunWithCompanyVariables } from "@/lib/company/run-policy";
import { companyVariableKeys } from "@/lib/company-variables";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { orgForWorkflowRead } from "@/lib/datos/access";
import { datosEnabled } from "@/lib/datos/core";
import { canDefineDatosFields } from "@/lib/datos/frontend";
import { db } from "@/lib/db";
import {
  workflowExecutionLogs,
  workflowExecutions,
  workflowShares,
  workflows,
} from "@/lib/db/schema";
import { buildResumePlan } from "@/lib/reliability/resume-plan";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { needsDatosContext, startWorkflowRun } from "@/lib/workflows/start-run";

/**
 * Reintentar una corrida desde el paso que falló, sin volver a ejecutar los
 * pasos anteriores.
 *
 * Se crea una corrida nueva (la original no se toca), con las salidas
 * guardadas de los pasos que ya habían terminado bien. Las mismas
 * autorizaciones que el botón Ejecutar: dueño del flujo o alguien con acceso
 * compartido.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ executionId: string }> }
) {
  try {
    const { executionId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const fromNodeId =
      typeof body.fromNodeId === "string" && body.fromNodeId
        ? body.fromNodeId
        : undefined;

    const [row] = await db
      .select({
        execution: workflowExecutions,
        workflow: workflows,
      })
      .from(workflowExecutions)
      .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
      .where(eq(workflowExecutions.id, executionId))
      .limit(1);

    if (!row) {
      return NextResponse.json(
        { error: "Corrida no encontrada." },
        { status: 404 }
      );
    }

    const { execution, workflow } = row;
    if (workflow.userId !== session.user.id) {
      const [share] = await db
        .select({ id: workflowShares.id })
        .from(workflowShares)
        .where(
          and(
            eq(workflowShares.workflowId, workflow.id),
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
      .select({
        nodeId: workflowExecutionLogs.nodeId,
        nodeName: workflowExecutionLogs.nodeName,
        status: workflowExecutionLogs.status,
        output: workflowExecutionLogs.output,
        startedAt: workflowExecutionLogs.startedAt,
      })
      .from(workflowExecutionLogs)
      .where(eq(workflowExecutionLogs.executionId, executionId));

    const plan = buildResumePlan({
      logs: logs.map((log) => ({
        nodeId: log.nodeId,
        nodeName: log.nodeName,
        status: log.status,
        output: log.output,
        startedAt: log.startedAt,
      })),
      ...(fromNodeId ? { fromNodeId } : {}),
    });

    if (!plan.ok) {
      return NextResponse.json({ error: plan.reason }, { status: 400 });
    }

    const nodes = (workflow.nodes ?? []) as WorkflowNode[];
    // Unir arma su salida con lo que entregó cada rama: si se reanuda ahí, no
    // hay ramas que hayan llegado en esta corrida y siempre fallaría.
    const targetNode = nodes.find((node) => node.id === plan.fromNodeId);
    if (targetNode?.data?.config?.actionType === "Unir") {
      return NextResponse.json(
        {
          error:
            "El paso que falló es un Unir: junta lo que entregan sus ramas y esas ramas no corren en un reintento. Ejecutá el flujo completo.",
        },
        { status: 409 }
      );
    }
    if (!targetNode) {
      return NextResponse.json(
        {
          error:
            "Ese paso ya no existe en el flujo: el flujo cambió desde esta corrida. Ejecutalo completo.",
        },
        { status: 409 }
      );
    }

    // Mismas compuertas que el botón Ejecutar: variables de empresa y Datos.
    let companyScope: { userId: string; organizationId: string } | undefined;
    if (companyVariableKeys(workflow.nodes).length) {
      const [runScope] = await db
        .select({ organizationId: managementWorkflowScopes.organizationId })
        .from(managementWorkflowScopes)
        .where(eq(managementWorkflowScopes.workflowId, workflow.id));
      if (
        !(
          runScope &&
          canRunWithCompanyVariables({
            userId: workflow.userId,
            organizationId: runScope.organizationId,
            workflowId: workflow.id,
          })
        )
      ) {
        return NextResponse.json(
          {
            error:
              "Las variables de empresa todavía no están habilitadas para ejecutar. No se inició ningún servicio.",
          },
          { status: 409 }
        );
      }
      companyScope = {
        userId: workflow.userId,
        organizationId: runScope.organizationId,
      };
    }

    let dataOrganizationId: string | undefined;
    let dataCanDefineFields = false;
    if (needsDatosContext(workflow.nodes)) {
      const dataCtx = datosEnabled()
        ? await orgForWorkflowRead(request, workflow.id)
        : null;
      if (!dataCtx) {
        return NextResponse.json(
          {
            error:
              "Datos no está disponible para este workflow todavía. No se inició ningún servicio.",
          },
          { status: 409 }
        );
      }
      dataOrganizationId = dataCtx.organizationId;
      dataCanDefineFields = canDefineDatosFields(dataCtx.memberRole);
    }

    const run = await startWorkflowRun({
      workflowId: workflow.id,
      nodes,
      edges: (workflow.edges ?? []) as WorkflowEdge[],
      runnerUserId: session.user.id,
      input: (execution.input ?? {}) as Record<string, unknown>,
      companyScope,
      dataOrganizationId,
      dataCanDefineFields,
      triggerKind: "retry",
      retryOfExecutionId: executionId,
      retryFromNodeId: plan.fromNodeId,
      resume: {
        fromNodeId: plan.fromNodeId,
        priorOutputs: plan.priorOutputs,
      },
    });

    if (!run.ok) {
      return NextResponse.json(
        { error: run.error, ...(run.extra ?? {}) },
        { status: run.status }
      );
    }

    return NextResponse.json({
      executionId: run.executionId,
      status: "running",
      fromNodeId: plan.fromNodeId,
      repeatsLoopItems: plan.repeatsLoopItems,
    });
  } catch (error) {
    console.error("Failed to retry run:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo reintentar.",
      },
      { status: 500 }
    );
  }
}
