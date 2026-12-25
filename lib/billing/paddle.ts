import "server-only";

import { paddleApiBase, paddleApiKey } from "./config";

export type PaddleResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

type PaddleEnvelope<T> = { data?: T; error?: { detail?: string } };

async function paddleFetch<T>(
  path: string,
  init: { method: string; body?: unknown }
): Promise<PaddleResult<T>> {
  const key = paddleApiKey();
  if (!key) {
    return { ok: false, status: 500, error: "Paddle no esta configurado." };
  }
  try {
    const response = await fetch(`${paddleApiBase()}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as PaddleEnvelope<T>) : {};
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: parsed.error?.detail || `Paddle respondio ${response.status}.`,
      };
    }
    return { ok: true, data: parsed.data as T };
  } catch (error) {
    return {
      ok: false,
      status: 502,
      error:
        error instanceof Error ? error.message : "Fallo la llamada a Paddle.",
    };
  }
}

export type PaddleTransaction = {
  id: string;
  status: string;
  checkout?: { url?: string | null } | null;
};

/** Transaccion con checkout hospedado por Paddle: el cliente paga alla. */
export function createCheckoutTransaction(input: {
  priceId: string;
  organizationId: string;
  userId: string;
  customerId?: string | null;
}): Promise<PaddleResult<PaddleTransaction>> {
  return paddleFetch<PaddleTransaction>("/transactions", {
    method: "POST",
    body: {
      items: [{ price_id: input.priceId, quantity: 1 }],
      collection_mode: "automatic",
      custom_data: {
        organization_id: input.organizationId,
        user_id: input.userId,
      },
      ...(input.customerId ? { customer_id: input.customerId } : {}),
    },
  });
}

export type PaddleSubscription = {
  id: string;
  status: string;
  customer_id: string;
  custom_data?: Record<string, unknown> | null;
  current_billing_period?: { starts_at?: string; ends_at?: string } | null;
  billing_cycle?: { interval?: string; frequency?: number } | null;
  items?: Array<{ price?: { id?: string } | null }>;
  scheduled_change?: { action?: string; effective_at?: string } | null;
};

export function getSubscription(
  subscriptionId: string
): Promise<PaddleResult<PaddleSubscription>> {
  return paddleFetch<PaddleSubscription>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    { method: "GET" }
  );
}

/** Cambio de plan: prorrateo inmediato sobre el precio nuevo. */
export function updateSubscriptionPrice(
  subscriptionId: string,
  priceId: string
): Promise<PaddleResult<PaddleSubscription>> {
  return paddleFetch<PaddleSubscription>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    {
      method: "PATCH",
      body: {
        items: [{ price_id: priceId, quantity: 1 }],
        proration_billing_mode: "prorated_immediately",
      },
    }
  );
}

export function cancelSubscription(
  subscriptionId: string,
  effectiveFrom: "next_billing_period" | "immediately"
): Promise<PaddleResult<PaddleSubscription>> {
  return paddleFetch<PaddleSubscription>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    { method: "POST", body: { effective_from: effectiveFrom } }
  );
}

/** Portal de Paddle: el cliente cambia medio de pago o cancela ahi. */
export function createPortalSession(
  customerId: string
): Promise<PaddleResult<{ urls?: { general?: { overview?: string } } }>> {
  return paddleFetch<{ urls?: { general?: { overview?: string } } }>(
    `/customers/${encodeURIComponent(customerId)}/portal-sessions`,
    { method: "POST", body: {} }
  );
}
