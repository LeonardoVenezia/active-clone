import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  type BillingPlan,
  billingEvents,
  billingPlans,
  type CompanySubscription,
  companySubscriptions,
} from "@/lib/db/schema";
import { planForPriceId } from "./config";
import { type CompanyBillingState, nextState } from "./events";
import type { PaddleSubscription } from "./paddle";
import { DEFAULT_PLANS, type PlanInterval, type PlanLimits } from "./plans";

/**
 * Todas las lecturas toleran que la migracion 0016 no este aplicada todavia
 * (un preview puede apuntar a una base sin las tablas): en ese caso la app
 * sigue funcionando sin cobro en vez de romperse.
 */
/**
 * Estado del almacenamiento de cobro: sirve para confirmar, desde la app, que
 * la migración 0016 está aplicada en esta base.
 */
export async function billingStorage(): Promise<{
  ready: boolean;
  plans: number;
  subscriptions: number;
}> {
  try {
    const rows = await db.execute<{
      plans: number;
      subscriptions: number;
    }>(sql`select
      (select count(*) from billing_plans)::int as plans,
      (select count(*) from company_subscriptions)::int as subscriptions`);
    const row = Array.isArray(rows) ? rows[0] : null;
    return {
      ready: true,
      plans: Number(row?.plans ?? 0),
      subscriptions: Number(row?.subscriptions ?? 0),
    };
  } catch {
    return { ready: false, plans: 0, subscriptions: 0 };
  }
}

export async function getCompanyBilling(
  organizationId: string
): Promise<CompanySubscription | null> {
  try {
    const [row] = await db
      .select()
      .from(companySubscriptions)
      .where(eq(companySubscriptions.organizationId, organizationId));
    return row || null;
  } catch {
    return null;
  }
}

export async function getPlans(): Promise<BillingPlan[]> {
  try {
    const rows = await db
      .select()
      .from(billingPlans)
      .where(eq(billingPlans.active, true))
      .orderBy(billingPlans.sortOrder);
    if (rows.length) {
      return rows;
    }
  } catch {
    // sin tabla: seguimos con los defaults
  }
  return DEFAULT_PLANS.map((plan) => ({
    code: plan.code,
    name: plan.name,
    tagline: plan.tagline,
    monthlyCents: plan.monthlyCents,
    yearlyCents: plan.yearlyCents,
    limits: plan.limits as unknown as Record<string, number | null>,
    custom: plan.custom,
    sortOrder: plan.sortOrder,
    active: true,
    updatedAt: new Date(),
  }));
}

export async function findPlan(
  planCode: string
): Promise<{ planCode: string; limits: PlanLimits; custom: boolean } | null> {
  const plans = await getPlans();
  const found = plans.find((plan) => plan.code === planCode);
  if (!found) {
    return null;
  }
  return {
    planCode: found.code,
    limits: (found.limits || {}) as unknown as PlanLimits,
    custom: found.custom,
  };
}

export type ManualPlanInput = {
  organizationId: string;
  planCode: string;
  status?: string;
  interval?: PlanInterval;
  note?: string | null;
  limitsOverride?: PlanLimits | null;
  updatedBy: string;
};

/** Cambio a mano: lo usa Leo cuando acuerda algo distinto. */
export async function setManualPlan(input: ManualPlanInput) {
  const [row] = await db
    .insert(companySubscriptions)
    .values({
      organizationId: input.organizationId,
      planCode: input.planCode,
      status: input.status || "active",
      interval: input.interval || "month",
      source: "manual",
      limitsOverride: input.limitsOverride ?? null,
      note: input.note ?? null,
      updatedBy: input.updatedBy,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: companySubscriptions.organizationId,
      set: {
        planCode: input.planCode,
        status: input.status || "active",
        interval: input.interval || "month",
        source: "manual",
        limitsOverride: input.limitsOverride ?? null,
        note: input.note ?? null,
        updatedBy: input.updatedBy,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

export async function findBillingBySubscriptionId(subscriptionId: string) {
  const [row] = await db
    .select()
    .from(companySubscriptions)
    .where(eq(companySubscriptions.paddleSubscriptionId, subscriptionId));
  return row || null;
}

function organizationIdFromSubscription(
  subscription: PaddleSubscription
): string | null {
  const value = subscription.custom_data?.organization_id;
  return typeof value === "string" && value ? value : null;
}

export function subscriptionFields(subscription: PaddleSubscription) {
  const priceId = subscription.items?.[0]?.price?.id || null;
  const fromPrice = priceId ? planForPriceId(priceId) : null;
  const interval: PlanInterval =
    subscription.billing_cycle?.interval === "year" ? "year" : "month";
  const starts = subscription.current_billing_period?.starts_at;
  const ends = subscription.current_billing_period?.ends_at;
  return {
    planCode: fromPrice?.planCode ?? null,
    interval: fromPrice?.interval ?? interval,
    priceId,
    status: subscription.status,
    customerId: subscription.customer_id,
    cancelAtPeriodEnd: subscription.scheduled_change?.action === "cancel",
    periodStart: starts ? new Date(starts) : null,
    periodEnd: ends ? new Date(ends) : null,
  };
}

/**
 * Aplica una suscripcion de Paddle sobre la empresa. Si el precio no esta
 * mapeado a un plan, se conserva el plan actual y solo se actualiza el estado:
 * preferimos no degradar a nadie por una variable de entorno faltante.
 */
export async function applyPaddleSubscription(
  subscription: PaddleSubscription,
  occurredAt: string | null = null
): Promise<{ organizationId: string | null }> {
  const existing = await findBillingBySubscriptionId(subscription.id);
  const organizationId =
    organizationIdFromSubscription(subscription) ||
    existing?.organizationId ||
    null;
  if (!organizationId) {
    return { organizationId: null };
  }
  const current: CompanyBillingState = {
    planCode: existing?.planCode || null,
    status: existing?.status || "none",
    interval: (existing?.interval as "month" | "year") || "month",
    cancelAtPeriodEnd: existing?.cancelAtPeriodEnd,
    paddleSubscriptionId: existing?.paddleSubscriptionId || null,
    lastEventAt: existing?.lastEventAt
      ? existing.lastEventAt.toISOString()
      : null,
  };
  const next = nextState(
    current,
    { kind: "subscription", subscription, occurredAt },
    planForPriceId
  );
  if (next === current) {
    return { organizationId };
  }
  const fields = subscriptionFields(subscription);
  const planCode = next.planCode || "base";
  const values = {
    organizationId,
    planCode,
    status: next.status,
    interval: next.interval,
    source: "paddle",
    paddleSubscriptionId: subscription.id,
    paddleCustomerId: fields.customerId,
    paddlePriceId: fields.priceId,
    currentPeriodStart: fields.periodStart,
    currentPeriodEnd: fields.periodEnd,
    cancelAtPeriodEnd: next.cancelAtPeriodEnd,
    lastEventAt: next.lastEventAt ? new Date(next.lastEventAt) : null,
    updatedAt: new Date(),
  };
  await db
    .insert(companySubscriptions)
    .values(values)
    .onConflictDoUpdate({
      target: companySubscriptions.organizationId,
      set: {
        planCode: values.planCode,
        status: values.status,
        interval: values.interval,
        source: values.source,
        paddleSubscriptionId: values.paddleSubscriptionId,
        paddleCustomerId: values.paddleCustomerId,
        paddlePriceId: values.paddlePriceId,
        currentPeriodStart: values.currentPeriodStart,
        currentPeriodEnd: values.currentPeriodEnd,
        cancelAtPeriodEnd: values.cancelAtPeriodEnd,
        lastEventAt: values.lastEventAt,
        updatedAt: values.updatedAt,
      },
    });
  return { organizationId };
}

/** Marca el estado sin tocar el plan (pago fallido, pausa, reembolso). */
export async function setSubscriptionStatus(
  subscriptionId: string,
  status: string,
  occurredAt: string | null = null
): Promise<string | null> {
  const row = await findBillingBySubscriptionId(subscriptionId);
  if (!row) {
    return null;
  }
  const current: CompanyBillingState = {
    planCode: row.planCode,
    status: row.status,
    interval: (row.interval as "month" | "year") || "month",
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    paddleSubscriptionId: row.paddleSubscriptionId,
    lastEventAt: row.lastEventAt ? row.lastEventAt.toISOString() : null,
  };
  const next = nextState(
    current,
    { kind: "status", status: status as "active" | "past_due", occurredAt },
    planForPriceId
  );
  if (
    next.status === current.status &&
    next.lastEventAt === current.lastEventAt
  ) {
    return row.organizationId;
  }
  await db
    .update(companySubscriptions)
    .set({
      status: next.status,
      lastEventAt: next.lastEventAt ? new Date(next.lastEventAt) : null,
      updatedAt: new Date(),
    })
    .where(eq(companySubscriptions.organizationId, row.organizationId));
  return row.organizationId;
}

export async function recordBillingEvent(input: {
  id: string;
  type: string;
  organizationId: string | null;
  subscriptionId: string | null;
  payload: Record<string, unknown>;
}): Promise<boolean> {
  const inserted = await db
    .insert(billingEvents)
    .values({
      id: input.id,
      type: input.type,
      organizationId: input.organizationId,
      paddleSubscriptionId: input.subscriptionId,
      payload: input.payload,
    })
    .onConflictDoNothing()
    .returning({ id: billingEvents.id });
  return inserted.length > 0;
}

export async function findBillingEvent(id: string) {
  const [row] = await db
    .select({
      id: billingEvents.id,
      processedAt: billingEvents.processedAt,
      error: billingEvents.error,
    })
    .from(billingEvents)
    .where(eq(billingEvents.id, id));
  return row || null;
}

export async function markBillingEvent(id: string, error?: string | null) {
  await db
    .update(billingEvents)
    .set({ processedAt: new Date(), error: error ?? null })
    .where(eq(billingEvents.id, id));
}

export async function recentBillingEvents(organizationId: string, limit = 20) {
  try {
    return await db
      .select({
        id: billingEvents.id,
        type: billingEvents.type,
        receivedAt: billingEvents.receivedAt,
        error: billingEvents.error,
      })
      .from(billingEvents)
      .where(and(eq(billingEvents.organizationId, organizationId)))
      .orderBy(desc(billingEvents.receivedAt))
      .limit(limit);
  } catch {
    return [];
  }
}
