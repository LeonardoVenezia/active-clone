import { NextResponse } from "next/server";
import { paddleWebhookSecret } from "@/lib/billing/config";
import { eventEffect } from "@/lib/billing/events";
import { verifyPaddleSignature } from "@/lib/billing/signature";
import {
  applyPaddleSubscription,
  findBillingBySubscriptionId,
  findBillingEvent,
  markBillingEvent,
  recordBillingEvent,
  setSubscriptionStatus,
} from "@/lib/billing/store";

type PaddleEvent = {
  event_id?: string;
  event_type?: string;
  occurred_at?: string;
  data?: Record<string, unknown>;
};

/**
 * Webhook de Paddle: verifica la firma sobre el cuerpo CRUDO, guarda el evento
 * (idempotente por event_id) y recién después aplica el cambio de estado.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: la verificación de firma y el despacho por tipo van juntos a propósito
export async function POST(request: Request) {
  const secret = paddleWebhookSecret();
  if (!secret) {
    return NextResponse.json(
      { error: "El webhook no está configurado." },
      { status: 503 }
    );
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
  if (!(eventId && eventType)) {
    return NextResponse.json({ error: "Evento incompleto." }, { status: 400 });
  }
  const data = event.data || {};
  const customData = data.custom_data as Record<string, unknown> | undefined;
  let subscriptionId: string | null = null;
  if (typeof data.subscription_id === "string") {
    subscriptionId = data.subscription_id;
  } else if (
    eventType.startsWith("subscription.") &&
    typeof data.id === "string"
  ) {
    subscriptionId = data.id;
  }
  const known = await findBillingBySubscriptionId(subscriptionId || "").catch(
    () => null
  );
  let organizationId =
    known?.organizationId ||
    (typeof customData?.organization_id === "string"
      ? (customData.organization_id as string)
      : null);

  // Un evento que ya se aplicó bien es un reintento y no se repite. Uno que
  // quedó guardado con error se vuelve a aplicar: si no, se pierde para siempre.
  const prior = await findBillingEvent(eventId).catch(() => null);
  if (prior?.processedAt && !prior.error) {
    return NextResponse.json({ ok: true, duplicate: true });
  }
  const fresh = await recordBillingEvent({
    id: eventId,
    type: eventType,
    organizationId,
    subscriptionId,
    payload: event as Record<string, unknown>,
  }).catch(() => false);
  if (!(fresh || prior)) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  try {
    const occurredAt =
      typeof event.occurred_at === "string" ? event.occurred_at : null;
    const effect = eventEffect(eventType, data, occurredAt);
    if (effect.kind === "subscription") {
      const applied = await applyPaddleSubscription(
        effect.subscription,
        effect.occurredAt
      );
      organizationId = applied.organizationId || organizationId;
    } else if (effect.kind === "status" && subscriptionId) {
      await setSubscriptionStatus(
        subscriptionId,
        effect.status,
        effect.occurredAt
      );
    }
    // Reembolsos (adjustment.created) y el resto se guardan para revisión: un
    // reembolso parcial no equivale a cancelar, así que no tocamos el acceso.
    await markBillingEvent(eventId, null);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error desconocido";
    await markBillingEvent(eventId, message).catch((markError: Error) => {
      console.error(
        "[Billing] no se pudo marcar el evento:",
        markError.message
      );
    });
    console.error("[Billing] webhook apply failed:", message);
    return NextResponse.json(
      { error: "No se pudo aplicar el evento." },
      { status: 500 }
    );
  }
}
