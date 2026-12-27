import "server-only";

import { and, eq } from "drizzle-orm";
import { start } from "workflow/api";
import { canRunWorkflow } from "@/lib/billing/entitlements";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { datosEnabled } from "@/lib/datos/core";
import { canDefineDatosFields } from "@/lib/datos/frontend";
import { db } from "@/lib/db";
import {
  getIntegrationById,
  validateWorkflowIntegrations,
} from "@/lib/db/integrations";
import {
  integrationEvents,
  members,
  workflowExecutions,
  workflows,
} from "@/lib/db/schema";
import type { IntegrationType } from "@/lib/types/integration";
import { executeWorkflow } from "@/lib/workflow-executor.workflow";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { runGraphFor } from "@/lib/workflows/published";
import type { RunGraph } from "@/lib/workflows/published-graph";
import { needsDatosContext } from "@/lib/workflows/start-run";
import { getCredentialMapping, getIntegration } from "@/plugins";

import { loadWebhookHandler } from "./integration-webhook-handlers";

const MAX_BODY_BYTES = 1024 * 1024;

export type IntegrationWebhookResult = {
  status: number;
  body: Record<string, unknown>;
};

/**
 * Start every active workflow of the connection's owner whose trigger is
 * this event from this exact connection. Returns how many runs were started.
 */
/** Arranca una corrida para este evento. Devuelve si llegó a arrancar. */
async function arrancarCorridaDelEvento(params: {
  workflow: typeof workflows.$inferSelect;
  nodes: WorkflowNode[];
  graph: RunGraph;
  data: Record<string, unknown>;
}): Promise<boolean> {
  const { workflow, nodes, graph, data } = params;
  try {
    const allowance = await canRunWorkflow(workflow.id);
    if (!allowance.ok) {
      console.error("[Integration Webhook] Plan limit:", allowance.error);
      return false;
    }
    const [execution] = await db
      .insert(workflowExecutions)
      .values({
        workflowId: workflow.id,
        userId: workflow.userId,
        status: "running",
        input: data,
      })
      .returning();

    const datos = await contextoDeDatos(nodes, workflow);
    if ("error" in datos) {
      await db
        .update(workflowExecutions)
        .set({
          status: "error",
          error: datos.error,
          completedAt: new Date(),
        })
        .where(eq(workflowExecutions.id, execution.id));
      return false;
    }

    try {
      start(executeWorkflow, [
        {
          nodes,
          edges: graph.edges as WorkflowEdge[],
          ...(graph.versionId ? { workflowVersionId: graph.versionId } : {}),
          ...(graph.version == null ? {} : { workflowVersion: graph.version }),
          triggerInput: data,
          executionId: execution.id,
          workflowId: workflow.id,
          dataOrganizationId: datos.organizationId,
          dataCanDefineFields: datos.canDefineFields,
        },
      ]);
      return true;
    } catch (error) {
      await db
        .update(workflowExecutions)
        .set({
          status: "error",
          error: error instanceof Error ? error.message : "Failed to start",
          completedAt: new Date(),
        })
        .where(eq(workflowExecutions.id, execution.id));
      return false;
    }
  } catch (error) {
    console.error("[Integration Webhook] Could not start workflow:", error);
    return false;
  }
}

/**
 * Datos: la empresa sale del alcance del workflow en el servidor y de la
 * membresía del dueño (que es quien corre). Sin esto, un paso de Datos en un
 * flujo disparado por webhook se corta con "Este workflow no pertenece a una
 * empresa".
 */
async function contextoDeDatos(
  nodes: WorkflowNode[],
  workflow: { id: string; userId: string }
): Promise<
  | { error: string }
  | { organizationId: string | undefined; canDefineFields: boolean }
> {
  if (!(needsDatosContext(nodes) && datosEnabled())) {
    return { organizationId: undefined, canDefineFields: false };
  }
  const [scope] = await db
    .select({
      organizationId: managementWorkflowScopes.organizationId,
      role: members.role,
    })
    .from(managementWorkflowScopes)
    .innerJoin(
      members,
      and(
        eq(members.organizationId, managementWorkflowScopes.organizationId),
        eq(members.userId, workflow.userId)
      )
    )
    .where(eq(managementWorkflowScopes.workflowId, workflow.id));
  if (!scope) {
    console.error(
      "[Integration Webhook] Workflow has Datos steps but no company scope:",
      workflow.id
    );
    return {
      error:
        "Este workflow no pertenece a una empresa: Datos no está disponible.",
    };
  }
  return {
    organizationId: scope.organizationId,
    canDefineFields: canDefineDatosFields(scope.role),
  };
}

/** ¿Este workflow se dispara con este evento? */
function disparaEsteEvento(
  nodes: WorkflowNode[],
  params: { triggerId: string; integrationId: string }
): boolean {
  const trigger = nodes.find((node) => node.data.type === "trigger");
  const config = trigger?.data.config;
  return (
    config?.triggerType === "Integration" &&
    config.integrationTrigger === params.triggerId &&
    config.integrationId === params.integrationId
  );
}

/** Las integraciones del workflow tienen que ser del dueño y existir. */
async function integracionesValidas(
  nodes: WorkflowNode[],
  workflow: { id: string; userId: string }
): Promise<boolean> {
  const validation = await validateWorkflowIntegrations(nodes, workflow.userId);
  if (validation.valid) {
    return true;
  }
  console.error(
    "[Integration Webhook] Workflow has invalid integration references:",
    workflow.id
  );
  return false;
}

async function startWorkflowsForEvent(params: {
  userId: string;
  integrationId: string;
  triggerId: string; // "{type}/{slug}"
  data: Record<string, unknown>;
}): Promise<number> {
  const activeWorkflows = await db
    .select()
    .from(workflows)
    .where(
      and(eq(workflows.userId, params.userId), eq(workflows.active, true))
    );

  let started = 0;
  for (const workflow of activeWorkflows) {
    // Dispara y corre la versión publicada; sin versión publicada, el borrador.
    const graph = await runGraphFor({
      id: workflow.id,
      nodes: (workflow.nodes ?? []) as unknown[],
      edges: (workflow.edges ?? []) as unknown[],
      publishedVersionId: workflow.publishedVersionId ?? null,
    });
    const nodes = graph.nodes as WorkflowNode[];
    if (!disparaEsteEvento(nodes, params)) {
      continue;
    }

    const validas = await integracionesValidas(nodes, workflow);
    if (!validas) {
      continue;
    }

    if (
      await arrancarCorridaDelEvento({
        workflow,
        nodes,
        graph,
        data: params.data,
      })
    ) {
      started += 1;
    }
  }
  return started;
}

/**
 * Receive a webhook for one integration connection.
 *
 * Flow: find the connection -> verify the provider signature -> normalize the
 * payload into events -> store each event once (retries are dropped).
 *
 * Each new event then starts the owner's workflows that are switched on
 * ("active"), use this event as trigger, and point at this same connection.
 */
export async function receiveIntegrationWebhook(
  type: string,
  integrationId: string,
  request: Request
): Promise<IntegrationWebhookResult> {
  const plugin = getIntegration(type as IntegrationType);
  if (!plugin?.webhook) {
    return { status: 404, body: { error: "Webhooks not supported" } };
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return { status: 413, body: { error: "Payload too large" } };
  }
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return { status: 413, body: { error: "Payload too large" } };
  }

  // Same response for "no such connection" and "wrong type" so ids can't be probed.
  const integration = await getIntegrationById(integrationId);
  if (!integration || integration.type !== type) {
    return { status: 404, body: { error: "Not found" } };
  }

  const credentials = getCredentialMapping(
    plugin,
    integration.config as Record<string, unknown>
  );
  const webhookRequest = {
    headers: request.headers,
    rawBody,
    query: new URL(request.url).searchParams,
  };

  const handler = await loadWebhookHandler(type);
  const config = integration.config as Record<string, string | undefined>;

  const rejection = handler.verify(webhookRequest, credentials, config);
  if (rejection) {
    console.warn("[Integration Webhook] Rejected", type, rejection);
    return { status: 401, body: { error: "Invalid signature" } };
  }

  let events: ReturnType<typeof handler.parse>;
  try {
    events = handler.parse(webhookRequest, credentials, config);
  } catch {
    return { status: 400, body: { error: "Invalid payload" } };
  }

  let stored = 0;
  let started = 0;
  for (const event of events) {
    const inserted = await db
      .insert(integrationEvents)
      .values({
        integrationId: integration.id,
        userId: integration.userId,
        type,
        trigger: event.trigger,
        externalId: event.externalId,
        data: event.data,
      })
      .onConflictDoNothing()
      .returning({ id: integrationEvents.id });
    if (inserted.length === 0) {
      continue; // retried delivery, already handled
    }
    stored += 1;
    const runs = await startWorkflowsForEvent({
      userId: integration.userId,
      integrationId: integration.id,
      triggerId: `${type}/${event.trigger}`,
      data: event.data,
    });
    started += runs;
    if (runs > 0) {
      await db
        .update(integrationEvents)
        .set({ processedAt: new Date() })
        .where(eq(integrationEvents.id, inserted[0].id));
    }
  }

  return {
    status: 200,
    body: { received: events.length, stored, started },
  };
}

/**
 * Answer a provider's GET handshake for one connection (for example WhatsApp's
 * hub.challenge). Same 404 for unknown connections as the POST route.
 */
export async function answerWebhookHandshake(
  type: string,
  integrationId: string,
  request: Request
): Promise<{ status: number; body: string }> {
  const plugin = getIntegration(type as IntegrationType);
  if (!plugin?.webhook) {
    return { status: 404, body: "Not found" };
  }
  const integration = await getIntegrationById(integrationId);
  if (!integration || integration.type !== type) {
    return { status: 404, body: "Not found" };
  }
  const handler = await loadWebhookHandler(type);
  const credentials = getCredentialMapping(
    plugin,
    integration.config as Record<string, unknown>
  );
  const answer = handler.handshake?.(
    new URL(request.url).searchParams,
    credentials
  );
  return answer ?? { status: 404, body: "Not found" };
}
