/**
 * Prueba de punta a punta del cobro contra una base real (Neon de desarrollo o
 * un Postgres local con las migraciones aplicadas).
 *
 *   DATABASE_URL=postgres://... PADDLE_WEBHOOK_SECRET=test-secret \
 *   PADDLE_PRICE_BASE_MONTHLY=pri_base_m pnpm tsx tests/billing/billing.integration.ts
 *
 * Sin DATABASE_URL el archivo se saltea: no toca nada.
 */
// biome-ignore-all lint/suspicious/noMisplacedAssertion: script de integracion, no corre con el runner
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { computeSignature } from "../../lib/billing/signature";

const SECRET = "test-secret";
const orgId = `org-test-${randomUUID().slice(0, 8)}`;
const userId = `user-test-${randomUUID().slice(0, 8)}`;
const subscriptionId = "sub_01test0000000000000000000";

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: subscriptionId,
    status: "active",
    customer_id: "ctm_01test0000000000000000000",
    custom_data: { organization_id: orgId },
    billing_cycle: { interval: "month", frequency: 1 },
    items: [
      { price: { id: process.env.PADDLE_PRICE_BASE_MONTHLY || "pri_base_m" } },
    ],
    current_billing_period: {
      starts_at: "2026-12-01T00:00:00Z",
      ends_at: "2027-01-01T00:00:00Z",
    },
    ...overrides,
  };
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.log("billing.integration: sin DATABASE_URL, se saltea");
    return;
  }
  process.env.PADDLE_WEBHOOK_SECRET = SECRET;
  const { POST: webhook } = await import("../../app/api/billing/webhook/route");
  const { canActivateWorkflow, canAddUser, canRunWorkflow } = await import(
    "../../lib/billing/entitlements"
  );
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../../lib/db");
  const {
    billingEvents,
    companySubscriptions,
    members,
    organizations,
    users,
    workflowExecutions,
    workflows,
  } = await import("../../lib/db/schema");
  const { managementWorkflowScopes } = await import("../../lib/console/schema");

  async function send(eventType: string, data: Record<string, unknown>) {
    const body = JSON.stringify({
      event_id: `evt_${randomUUID().slice(0, 20)}`,
      event_type: eventType,
      data,
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const request = new Request("http://localhost/api/billing/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "paddle-signature": `ts=${ts};h1=${computeSignature(ts, body, SECRET)}`,
      },
      body,
    });
    const response = await webhook(request);
    return { status: response.status, json: await response.json() };
  }

  async function state() {
    const [found] = await db
      .select()
      .from(companySubscriptions)
      .where(eq(companySubscriptions.organizationId, orgId));
    return found || null;
  }

  await db.insert(users).values({
    id: userId,
    name: "Test",
    email: `${userId}@test.invalid`,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.insert(organizations).values({
    id: orgId,
    name: "Empresa test",
    slug: orgId,
    createdAt: new Date(),
  });
  await db.insert(members).values({
    id: `mem-${randomUUID().slice(0, 8)}`,
    organizationId: orgId,
    userId,
    role: "owner",
    createdAt: new Date(),
  });
  const workflowId = `wf-${randomUUID().slice(0, 8)}`;
  await db.insert(workflows).values({
    id: workflowId,
    name: "Flow test",
    userId,
    nodes: [],
    edges: [],
    active: false,
  });
  await db
    .insert(managementWorkflowScopes)
    .values({ workflowId, organizationId: orgId, assignedBy: userId });

  // Alta
  assert.equal(
    (await send("subscription.activated", subscription())).status,
    200
  );
  const row = await state();
  assert.equal(row?.planCode, "base");
  assert.equal(row?.status, "active");
  assert.equal(row?.source, "paddle");

  // Reintento del mismo evento: 200 y sin duplicar filas.
  const dupBody = JSON.stringify({
    event_id: "evt_dup",
    event_type: "subscription.updated",
    data: subscription(),
  });
  const ts = String(Math.floor(Date.now() / 1000));
  for (let i = 0; i < 2; i += 1) {
    const response = await webhook(
      new Request("http://localhost/api/billing/webhook", {
        method: "POST",
        headers: {
          "paddle-signature": `ts=${ts};h1=${computeSignature(ts, dupBody, SECRET)}`,
        },
        body: dupBody,
      })
    );
    assert.equal(response.status, 200);
  }
  const events = await db
    .select()
    .from(billingEvents)
    .where(eq(billingEvents.id, "evt_dup"));
  assert.equal(events.length, 1);

  // Firma inválida
  const bad = await webhook(
    new Request("http://localhost/api/billing/webhook", {
      method: "POST",
      headers: { "paddle-signature": `ts=${ts};h1=deadbeef` },
      body: dupBody,
    })
  );
  assert.equal(bad.status, 401);

  // Pago fallido y recuperación
  await send("transaction.payment_failed", { subscription_id: subscriptionId });
  assert.equal((await state())?.status, "past_due");
  await send("transaction.completed", { subscription_id: subscriptionId });
  assert.equal((await state())?.status, "active");

  // Cancelación
  await send(
    "subscription.canceled",
    await subscription({ status: "canceled" })
  );
  assert.equal((await state())?.status, "canceled");
  assert.equal((await canRunWorkflow(workflowId)).ok, false);

  // Límites: puesta a mano en Base (5 workflows / 3 usuarios / 3000 corridas).
  await db
    .update(companySubscriptions)
    .set({ status: "active", planCode: "base" })
    .where(eq(companySubscriptions.organizationId, orgId));

  const rows: Array<{
    id: string;
    workflowId: string;
    userId: string;
    status: "success";
    startedAt: Date;
  }> = [];
  for (let i = 0; i < 2999; i += 1) {
    rows.push({
      id: `run-${i}-${randomUUID().slice(0, 6)}`,
      workflowId,
      userId,
      status: "success" as const,
      startedAt: new Date(),
    });
  }
  for (let i = 0; i < rows.length; i += 500) {
    await db.insert(workflowExecutions).values(rows.slice(i, i + 500));
  }
  assert.equal(
    (await canRunWorkflow(workflowId)).ok,
    true,
    "2999 de 3000 tiene que poder correr"
  );
  await db.insert(workflowExecutions).values({
    id: `run-last-${randomUUID().slice(0, 6)}`,
    workflowId,
    userId,
    status: "success",
    startedAt: new Date(),
  });
  const capped = await canRunWorkflow(workflowId);
  assert.equal(capped.ok, false, "3000 de 3000 no tiene que poder correr");

  // Activación: 5 activos llegan al tope, 4 no.
  for (let i = 0; i < 4; i += 1) {
    const id = `wf-act-${i}-${randomUUID().slice(0, 6)}`;
    await db.insert(workflows).values({
      id,
      name: `Activo ${i}`,
      userId,
      nodes: [],
      edges: [],
      active: true,
    });
    await db
      .insert(managementWorkflowScopes)
      .values({ workflowId: id, organizationId: orgId, assignedBy: userId });
  }
  assert.equal((await canActivateWorkflow(workflowId)).ok, true);
  const fifth = `wf-act-5-${randomUUID().slice(0, 6)}`;
  await db.insert(workflows).values({
    id: fifth,
    name: "Activo 5",
    userId,
    nodes: [],
    edges: [],
    active: true,
  });
  await db
    .insert(managementWorkflowScopes)
    .values({ workflowId: fifth, organizationId: orgId, assignedBy: userId });
  assert.equal((await canActivateWorkflow(workflowId)).ok, false);

  // Usuarios: 3 es el tope del plan Base.
  for (let i = 0; i < 2; i += 1) {
    const id = `user-more-${i}-${randomUUID().slice(0, 6)}`;
    await db.insert(users).values({
      id,
      name: `Miembro ${i}`,
      email: `${id}@test.invalid`,
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.insert(members).values({
      id: `mem-more-${i}-${randomUUID().slice(0, 6)}`,
      organizationId: orgId,
      userId: id,
      role: "member",
      createdAt: new Date(),
    });
  }
  assert.equal((await canAddUser(orgId)).ok, false);

  console.log(
    "billing.integration: alta, cobro, pago fallido, cancelación, dedupe, firma y topes OK"
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
