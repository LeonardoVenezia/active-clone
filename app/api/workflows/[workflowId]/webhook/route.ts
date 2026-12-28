import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { start } from "workflow/api";
import { withRunSlot } from "@/lib/billing/entitlements";
import { companyVariableKeys } from "@/lib/company-variables";
import { db } from "@/lib/db";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { workflowExecutions, workflows } from "@/lib/db/schema";
import { authenticateMcp } from "@/lib/mcp/auth";
import { bloqueosParaEjecutar } from "@/lib/mcp/guards";
import { executeWorkflow } from "@/lib/workflow-executor.workflow";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { runGraphFor } from "@/lib/workflows/published";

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
  input: Record<string, unknown>,
  workflowVersionId?: string,
  workflowVersion?: number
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
        ...(workflowVersionId ? { workflowVersionId } : {}),
        ...(workflowVersion === undefined ? {} : { workflowVersion }),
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

/**
 * Todas las condiciones para que un webhook pueda disparar: proyecto de la
 * clave, workflow activo, pasos que una clave no puede correr, disparador de
 * webhook, variables de empresa e integraciones del dueño.
 */
async function compuertasDelWebhook(params: {
  workflow: {
    id: string;
    userId: string;
    projectId: string | null;
    active: boolean | null;
    nodes: unknown;
  };
  auth: { projectId: string | null };
  graph: { nodes: unknown };
}): Promise<{ error: NextResponse } | { ok: true }> {
  const { workflow, auth, graph } = params;
  if (workflow.projectId !== auth.projectId) {
    return {
      error: NextResponse.json(
        {
          error:
            "Este workflow no es del proyecto de la clave, así que no lo puedo disparar. Usá una clave del proyecto donde está el workflow.",
        },
        { status: 403, headers: corsHeaders }
      ),
    };
  }
  if (!workflow.active) {
    return {
      error: NextResponse.json(
        {
          error:
            "El workflow está pausado: un webhook sólo dispara workflows activos. Se activa en la app, /workflows, el workflow, Activar o Pausar.",
        },
        { status: 409, headers: corsHeaders }
      ),
    };
  }
  const bloqueos = bloqueosParaEjecutar(graph.nodes as WorkflowNode[]);
  if (bloqueos.length > 0) {
    return {
      error: NextResponse.json(
        {
          error: `Este workflow tiene pasos que una clave no puede correr: ${bloqueos
            .map((b) => `${b.nodo} (${b.accion})`)
            .join(", ")}. Lo corre una persona desde la app.`,
        },
        { status: 403, headers: corsHeaders }
      ),
    };
  }
  const triggerNode = (graph.nodes as WorkflowNode[]).find(
    (node) => node.data.type === "trigger"
  );
  if (triggerNode?.data.config?.triggerType !== "Webhook") {
    return {
      error: NextResponse.json(
        { error: "This workflow is not configured for webhook triggers" },
        { status: 400, headers: corsHeaders }
      ),
    };
  }
  if (companyVariableKeys(graph.nodes).length) {
    return {
      error: NextResponse.json(
        {
          error:
            "Las variables de empresa todavía no están habilitadas para ejecutar. No se inició ningún servicio.",
        },
        { status: 409 }
      ),
    };
  }
  const validation = await validateWorkflowIntegrations(
    graph.nodes as WorkflowNode[],
    workflow.userId
  );
  if (!validation.valid) {
    console.error(
      "[Webhook] Invalid integration references:",
      validation.invalidIds
    );
    return {
      error: NextResponse.json(
        { error: "Workflow contains invalid integration references" },
        { status: 403, headers: corsHeaders }
      ),
    };
  }
  return { ok: true };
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
    // Lo que corre es la versión publicada; si nunca se publicó, el borrador.
    const graph = await runGraphFor({
      id: workflow.id,
      nodes: (workflow.nodes ?? []) as unknown[],
      edges: (workflow.edges ?? []) as unknown[],
      publishedVersionId: workflow.publishedVersionId ?? null,
    });

    const compuerta = await compuertasDelWebhook({ workflow, auth, graph });
    if ("error" in compuerta) {
      return compuerta.error;
    }

    // Parse request body
    const body = await request.json().catch(() => ({}));

    // El plan de la empresa decide si entra otra corrida este mes, igual que
    // en una corrida manual: el control y el alta van en la misma transacción
    // con lock por empresa, así dos webhooks simultáneos en el límite no pasan
    // los dos.
    const slot = await withRunSlot(workflowId, async (tx) => {
      const [row] = await tx
        .insert(workflowExecutions)
        .values({
          workflowId,
          userId: workflow.userId,
          status: "running",
          input: body,
          triggerKind: "webhook",
        })
        .returning();
      return row;
    });
    if (!slot.ok) {
      return NextResponse.json(
        { error: slot.error },
        { status: 409, headers: corsHeaders }
      );
    }
    const execution = slot.value;

    console.log("[Webhook] Created execution:", execution.id);

    // Execute the workflow in the background (don't await)
    executeWorkflowBackground(
      execution.id,
      workflowId,
      graph.nodes as WorkflowNode[],
      graph.edges as WorkflowEdge[],
      body,
      graph.versionId ?? undefined,
      graph.version ?? undefined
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
