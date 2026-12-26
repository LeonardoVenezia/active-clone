import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { start } from "workflow/api";
import { companyVariableKeys } from "@/lib/company-variables";
import { db } from "@/lib/db";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { workflowExecutions, workflows } from "@/lib/db/schema";
import { authenticateMcp } from "@/lib/mcp/auth";
import { bloqueosParaEjecutar } from "@/lib/mcp/guards";
import { executeWorkflow } from "@/lib/workflow-executor.workflow";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

// biome-ignore lint/nursery/useMaxParams: Background execution requires all workflow context
async function executeWorkflowBackground(
  executionId: string,
  workflowId: string,
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  input: Record<string, unknown>
) {
  try {
    console.log("[Webhook] Starting execution:", executionId);

    console.log("[Webhook] Calling executeWorkflow with:", {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      hasExecutionId: !!executionId,
      workflowId,
    });

    start(executeWorkflow, [
      {
        nodes,
        edges,
        triggerInput: input,
        executionId,
        workflowId,
      },
    ]);

    console.log("[Webhook] Workflow started successfully");
  } catch (error) {
    console.error("[Webhook] Error during execution:", error);
    console.error(
      "[Webhook] Error stack:",
      error instanceof Error ? error.stack : "N/A"
    );

    await db
      .update(workflowExecutions)
      .set({
        status: "error",
        error: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      })
      .where(eq(workflowExecutions.id, executionId));
  }
}

export function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;

    // Get workflow
    const workflow = await db.query.workflows.findFirst({
      where: eq(workflows.id, workflowId),
    });

    if (!workflow) {
      return NextResponse.json(
        { error: "Workflow not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    // La clave pasa por el mismo control que la superficie MCP: vencimiento,
    // proyecto y alcances. Sin esto, una clave sin corridas:ejecutar podía
    // correr cualquier webhook.
    const auth = await authenticateMcp(request);
    if (!auth.ok) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status, headers: corsHeaders }
      );
    }
    if (auth.scopes.length > 0 && !auth.scopes.includes("corridas:ejecutar")) {
      return NextResponse.json(
        {
          error:
            "Esta clave no tiene el alcance corridas:ejecutar, así que no puede disparar un webhook. El dueño o un admin del proyecto lo agrega en la app, Configuración, Claves de agente, la clave, Alcances.",
        },
        { status: 403, headers: corsHeaders }
      );
    }
    if (workflow.projectId !== auth.projectId) {
      return NextResponse.json(
        {
          error:
            "Este workflow no es del proyecto de la clave, así que no lo puedo disparar. Usá una clave del proyecto donde está el workflow.",
        },
        { status: 403, headers: corsHeaders }
      );
    }
    if (!workflow.active) {
      return NextResponse.json(
        {
          error:
            "El workflow está pausado: un webhook sólo dispara workflows activos. Se activa en la app, /workflows, el workflow, Activar o Pausar.",
        },
        { status: 409, headers: corsHeaders }
      );
    }
    const bloqueos = bloqueosParaEjecutar(workflow.nodes as WorkflowNode[]);
    if (bloqueos.length > 0) {
      return NextResponse.json(
        {
          error: `Este workflow tiene pasos que una clave no puede correr: ${bloqueos
            .map((b) => `${b.nodo} (${b.accion})`)
            .join(", ")}. Lo corre una persona desde la app.`,
        },
        { status: 403, headers: corsHeaders }
      );
    }

    // Verify this is a webhook-triggered workflow
    const triggerNode = (workflow.nodes as WorkflowNode[]).find(
      (node) => node.data.type === "trigger"
    );

    if (!triggerNode || triggerNode.data.config?.triggerType !== "Webhook") {
      return NextResponse.json(
        { error: "This workflow is not configured for webhook triggers" },
        { status: 400, headers: corsHeaders }
      );
    }

    if (companyVariableKeys(workflow.nodes).length) {
      return NextResponse.json(
        {
          error:
            "Las variables de empresa todavía no están habilitadas para ejecutar. No se inició ningún servicio.",
        },
        { status: 409 }
      );
    }
    // Validate that all integrationIds in workflow nodes belong to the workflow owner
    const validation = await validateWorkflowIntegrations(
      workflow.nodes as WorkflowNode[],
      workflow.userId
    );
    if (!validation.valid) {
      console.error(
        "[Webhook] Invalid integration references:",
        validation.invalidIds
      );
      return NextResponse.json(
        { error: "Workflow contains invalid integration references" },
        { status: 403, headers: corsHeaders }
      );
    }

    // Parse request body
    const body = await request.json().catch(() => ({}));

    // Create execution record
    const [execution] = await db
      .insert(workflowExecutions)
      .values({
        workflowId,
        userId: workflow.userId,
        status: "running",
        input: body,
      })
      .returning();

    console.log("[Webhook] Created execution:", execution.id);

    // Execute the workflow in the background (don't await)
    executeWorkflowBackground(
      execution.id,
      workflowId,
      workflow.nodes as WorkflowNode[],
      workflow.edges as WorkflowEdge[],
      body
    );

    // Return immediately with the execution ID
    return NextResponse.json(
      {
        executionId: execution.id,
        status: "running",
      },
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("[Webhook] Failed to start workflow execution:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to execute workflow",
      },
      { status: 500, headers: corsHeaders }
    );
  }
}
