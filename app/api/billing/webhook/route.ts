import { NextResponse } from "next/server";
import { paddleWebhookSecret } from "@/lib/billing/config";
import { verifyPaddleSignature } from "@/lib/billing/signature";
import type { PaddleSubscription } from "@/lib/billing/paddle";
import {
  applyPaddleSubscription,
  findBillingBySubscriptionId,
  markBillingEvent,
  recordBillingEvent,
  setSubscriptionStatus,
} from "@/lib/billing/store";

type PaddleEvent = {
  event_id?: string;
  event_type?: string;
  data?: Record<string, unknown>;
};

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.activated",
  "subscription.updated",
  "subscription.past_due",
  "subscription.paused",
  "subscription.resumed",
  "subscription.canceled",
]);

/**
 * Webhook de Paddle: verifica la firma sobre el cuerpo CRUDO, guarda el evento
 * (idempotente por event_id) y recién después aplica el cambio de estado.
 */
export async function POST(request: Request) {
  const secret = paddleWebhookSecret();
  if (!secret) {
    return NextResponse.json({ error: "El webhook no está configurado." }, { status: 503 });
  }
  const rawBody = await request.text();
  const signature = request.headers.get("paddle-signature");
  if (!verifyPaddleSignature({ header: signature, rawBody, secret })) {
    return NextResponse.json({ error: "Firma inválida." }, { status: 401 });
  }
  let event: PaddleEvent;
  try {
    event = JSON.parse(rawBody) as PaddleEvent;
  } catch {
    return NextResponse.json({ error: "Cuerpo inválido." }, { status: 400 });
  }
  const eventId = event.event_id;
  const eventType = event.event_type;
  if (!eventId || !eventType) {
    return NextResponse.json({ error: "Evento incompleto." }, { status: 400 });
  }
  const data = event.data || {};
  const customData = data.custom_data as Record<string, unknown> | undefined;
  const subscriptionId =
    typeof data.subscription_id === "string"
      ? data.subscription_id
      : eventType.startsWith("subscription.") && typeof data.id === "string"
        ? data.id
        : null;
  const known = await findBillingBySubscriptionId(subscriptionId || "").catch(() => null);
  let organizationId =
    known?.organizationId ||
    (typeof customData?.organization_id === "string"
      ? (customData.organization_id as string)
      : null);

  const fresh = await recordBillingEvent({
    id: eventId,
    type: eventType,
    organizationId,
    subscriptionId,
    payload: event as Record<string, unknown>,
  }).catch(() => false);
  if (!fresh) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  try {
    if (SUBSCRIPTION_EVENTS.has(eventType)) {
      const applied = await applyPaddleSubscription(data as unknown as PaddleSubscription);
      organizationId = applied.organizationId || organizationId;
    } else if (eventType === "transaction.completed") {
      if (subscriptionId) await setSubscriptionStatus(subscriptionId, "active");
    } else if (eventType === "transaction.payment_failed") {
      if (subscriptionId) await setSubscriptionStatus(subscriptionId, "past_due");
    }
    // Reembolsos (adjustment.created) y el resto se guardan para revisión: un
    // reembolso parcial no equivale a cancelar, así que no tocamos el acceso.
    await markBillingEvent(eventId, null);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    await markBillingEvent(eventId, message).catch(() => undefined);
    console.error("[Billing] webhook apply failed:", message);
    return NextResponse.json({ error: "No se pudo aplicar el evento." }, { status: 500 });
  }
}
