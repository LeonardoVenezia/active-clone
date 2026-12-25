import type { PaddleSubscription } from "./paddle";
import type { PlanInterval } from "./plans";

/**
 * Traduccion de un evento de Paddle a un efecto. Puro: la misma funcion que
 * usa el webhook es la que se prueba, sin base ni red de por medio.
 */
export type EventEffect =
  | { kind: "subscription"; subscription: PaddleSubscription }
  | { kind: "status"; status: "active" | "past_due" }
  | { kind: "record-only"; reason: string };

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.activated",
  "subscription.updated",
  "subscription.past_due",
  "subscription.paused",
  "subscription.resumed",
  "subscription.canceled",
]);

export function eventEffect(
  eventType: string,
  data: Record<string, unknown>
): EventEffect {
  if (SUBSCRIPTION_EVENTS.has(eventType)) {
    return { kind: "subscription", subscription: data as PaddleSubscription };
  }
  if (eventType === "transaction.completed") {
    return { kind: "status", status: "active" };
  }
  if (eventType === "transaction.payment_failed") {
    return { kind: "status", status: "past_due" };
  }
  if (eventType === "adjustment.created") {
    return { kind: "record-only", reason: "reembolso: se revisa a mano" };
  }
  return { kind: "record-only", reason: "evento sin efecto sobre el plan" };
}

export type CompanyBillingState = {
  planCode: string | null;
  status: string;
  interval: PlanInterval;
  cancelAtPeriodEnd: boolean;
  paddleSubscriptionId: string | null;
};

export const EMPTY_BILLING_STATE: CompanyBillingState = {
  planCode: null,
  status: "none",
  interval: "month",
  cancelAtPeriodEnd: false,
  paddleSubscriptionId: null,
};

export function subscriptionState(
  subscription: PaddleSubscription,
  mapPrice: (
    priceId: string
  ) => { planCode: string; interval: PlanInterval } | null
): CompanyBillingState {
  const priceId = subscription.items?.[0]?.price?.id;
  const fromPrice = priceId ? mapPrice(priceId) : null;
  const interval: PlanInterval =
    fromPrice?.interval ||
    (subscription.billing_cycle?.interval === "year" ? "year" : "month");
  return {
    planCode: fromPrice?.planCode || null,
    status: subscription.status,
    interval,
    cancelAtPeriodEnd: subscription.scheduled_change?.action === "cancel",
    paddleSubscriptionId: subscription.id,
  };
}

/**
 * Estado siguiente de una empresa. Un precio sin plan mapeado conserva el plan
 * actual: preferimos no degradar a nadie por una variable de entorno faltante.
 */
export function nextState(
  state: CompanyBillingState,
  effect: EventEffect,
  mapPrice: (
    priceId: string
  ) => { planCode: string; interval: PlanInterval } | null
): CompanyBillingState {
  if (effect.kind === "record-only") {
    return state;
  }
  if (effect.kind === "status") {
    return { ...state, status: effect.status };
  }
  const next = subscriptionState(effect.subscription, mapPrice);
  return {
    ...next,
    planCode: next.planCode || state.planCode,
  };
}
