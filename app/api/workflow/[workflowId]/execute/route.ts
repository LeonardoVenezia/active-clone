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
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { workflowShares, workflows } from "@/lib/db/schema";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { hasTriggerNode, NO_TRIGGER_ERROR } from "@/lib/workflow-trigger";
import { runGraphFor } from "@/lib/workflows/published";
import {
  needsDatosContext,
  prepareManualRun,
  startWorkflowRun,
} from "@/lib/workflows/start-run";

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: orquestador de ejecución con ramificaciones por tipo de paso; refactor queda fuera del alcance del pack
export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;

    // Get session
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get workflow and verify ownership
    const workflow = await db.query.workflows.findFirst({
      where: eq(workflows.id, workflowId),
    });

    if (!workflow) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404 }
      );
    }

    if (workflow.userId !== session.user.id) {
      // Flows can also be run by users they are explicitly shared with
      const share = await db.query.workflowShares.findFirst({
        where: and(
          eq(workflowShares.workflowId, workflowId),
          eq(workflowShares.sharedWithUserId, session.user.id)
        ),
      });
      if (!share) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    // Desde el editor, "Ejecutar" corre lo que la persona está viendo: el
    // borrador. Lo que corre para un cliente (la consola y su frontend) es la
    // versión publicada; si el flujo nunca se publicó, corre el borrador.
    const clientRun = request.headers.get("x-active-clone-run") === "published";
    const graph = clientRun
      ? await runGraphFor({
          id: workflow.id,
          nodes: (workflow.nodes ?? []) as unknown[],
          edges: (workflow.edges ?? []) as unknown[],
          publishedVersionId: workflow.publishedVersionId ?? null,
        })
      : {
          nodes: (workflow.nodes ?? []) as unknown[],
          edges: (workflow.edges ?? []) as unknown[],
          versionId: null,
          version: null,
          source: "draft" as const,
        };

    let companyScope: { userId: string; organizationId: string } | undefined;
    if (companyVariableKeys(graph.nodes).length) {
      // Company references stay closed except for an exact server-configured
      // owner/organization/workflow scope with both runtime flags enabled.
      const [runScope] = await db
        .select({ organizationId: managementWorkflowScopes.organizationId })
        .from(managementWorkflowScopes)
        .where(eq(managementWorkflowScopes.workflowId, workflowId));
      if (
        !(
          runScope &&
          canRunWithCompanyVariables({
            userId: workflow.userId,
            organizationId: runScope.organizationId,
            workflowId,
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
    // Datos: the organization comes from the server-side scope of this workflow,
    // never from the request or the node config. Closed unless enabled.
    let dataOrganizationId: string | undefined;
    let dataCanDefineFields = false;
    if (needsDatosContext(graph.nodes)) {
      // Same server decision as reading: owner/share AND membership of the
      // organization the workflow is scoped to (a share alone is not enough).
      const dataCtx = datosEnabled()
        ? await orgForWorkflowRead(request, workflowId)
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
      // Only owners/admins of the organization may define collection fields (decided here, on the server, from the runner's membership).
      dataCanDefineFields = canDefineDatosFields(dataCtx.memberRole);
    }
    // Validate integration references against the workflow owner (shared
    // editors run with the owner's connections)
    const validation = await validateWorkflowIntegrations(
      graph.nodes as WorkflowNode[],
      workflow.userId
    );
    if (!validation.valid) {
      console.error(
        "[Workflow Execute] Invalid integration references:",
        validation.invalidIds
      );
      return NextResponse.json(
        { error: "Workflow contains invalid integration references" },
        { status: 403 }
      );
    }

    // Sin disparador no hay corrida posible: se rechaza antes de crear la fila.
    if (!hasTriggerNode(graph.nodes)) {
      return NextResponse.json(
        { error: NO_TRIGGER_ERROR, noTrigger: true },
        { status: 400 }
      );
    }

    // Parse request body
    const body = await request.json().catch(() => ({}));
    const prepared = prepareManualRun(
      graph.nodes as WorkflowNode[],
      body.input || {}
    );
    if (!prepared.ok) {
      return NextResponse.json(
        { error: prepared.error, ...(prepared.extra ?? {}) },
        { status: prepared.status }
      );
    }
    const run = await startWorkflowRun({
      workflowId,
      nodes: graph.nodes as WorkflowNode[],
      edges: graph.edges as WorkflowEdge[],
      runnerUserId: session.user.id,
      input: prepared.input,
      companyScope,
      dataOrganizationId,
      dataCanDefineFields,
      ...(graph.versionId ? { workflowVersionId: graph.versionId } : {}),
      ...(graph.version === null ? {} : { workflowVersion: graph.version }),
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
    });
  } catch (error) {
    console.error("Failed to start workflow execution:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to execute workflow",
      },
      { status: 500 }
    );
  }
}
