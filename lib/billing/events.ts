import type { PaddleSubscription } from "./paddle";
import type { PlanInterval } from "./plans";

/**
 * Traduccion de un evento de Paddle a un efecto. Puro: la misma funcion que
 * usa el webhook es la que se prueba, sin base ni red de por medio.
 */
export type EventEffect =
  | {
      kind: "subscription";
      subscription: PaddleSubscription;
      occurredAt: string | null;
    }
  | { kind: "status"; status: "active" | "past_due"; occurredAt: string | null }
  | { kind: "record-only"; reason: string; occurredAt: string | null };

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
  data: Record<string, unknown>,
  occurredAt: string | null = null
): EventEffect {
  if (SUBSCRIPTION_EVENTS.has(eventType)) {
    return {
      kind: "subscription",
      subscription: data as PaddleSubscription,
      occurredAt,
    };
  }
  if (eventType === "transaction.completed") {
    return { kind: "status", status: "active", occurredAt };
  }
  if (eventType === "transaction.payment_failed") {
    return { kind: "status", status: "past_due", occurredAt };
  }
  if (eventType === "adjustment.created") {
    return {
      kind: "record-only",
      reason: "reembolso: se revisa a mano",
      occurredAt,
    };
  }
  return {
    kind: "record-only",
    reason: "evento sin efecto sobre el plan",
    occurredAt,
  };
}

export type CompanyBillingState = {
  planCode: string | null;
  status: string;
  interval: PlanInterval;
  cancelAtPeriodEnd: boolean;
  paddleSubscriptionId: string | null;
  lastEventAt: string | null;
};

export const EMPTY_BILLING_STATE: CompanyBillingState = {
  planCode: null,
  status: "none",
  interval: "month",
  cancelAtPeriodEnd: false,
  paddleSubscriptionId: null,
  lastEventAt: null,
};

export function subscriptionState(
  subscription: PaddleSubscription,
  mapPrice: (
    priceId: string
  ) => { planCode: string; interval: PlanInterval } | null
): Omit<CompanyBillingState, "lastEventAt"> {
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

function isStale(state: CompanyBillingState, occurredAt: string | null) {
  if (!(occurredAt && state.lastEventAt)) {
    return false;
  }
  const incoming = new Date(occurredAt).getTime();
  const current = new Date(state.lastEventAt).getTime();
  if (!(Number.isFinite(incoming) && Number.isFinite(current))) {
    return false;
  }
  return incoming < current;
}

/**
 * Estado siguiente de una empresa.
 * - Un evento más viejo que el último aplicado se descarta (llegan fuera de orden).
 * - Un cobro sólo reactiva una suscripción que estaba en past_due: nunca
 *   resucita una cancelada ni una pausada.
 * - Un precio sin plan mapeado conserva el plan actual en vez de degradar.
 */
export function nextState(
  state: CompanyBillingState,
  effect: EventEffect,
  mapPrice: (
    priceId: string
  ) => { planCode: string; interval: PlanInterval } | null
): CompanyBillingState {
  if (isStale(state, effect.occurredAt)) {
    return state;
  }
  const lastEventAt = effect.occurredAt ?? state.lastEventAt;
  if (effect.kind === "record-only") {
    return state;
  }
  if (effect.kind === "status") {
    if (effect.status === "active" && state.status !== "past_due") {
      return { ...state, lastEventAt };
    }
    if (effect.status === "past_due" && state.status === "canceled") {
      return { ...state, lastEventAt };
    }
    return { ...state, status: effect.status, lastEventAt };
  }
  const next = subscriptionState(effect.subscription, mapPrice);
  return {
    ...next,
    planCode: next.planCode || state.planCode,
    lastEventAt,
  };
}
