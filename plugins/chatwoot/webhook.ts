import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  IntegrationWebhookEvent,
  IntegrationWebhookHandler,
} from "../registry";

// Chatwoot signs every delivery with the webhook secret shown when the webhook is created:
// X-Chatwoot-Signature = "sha256=" + HMAC-SHA256(secret, "{X-Chatwoot-Timestamp}.{raw body}").
// https://www.chatwoot.com/hc/user-guide/articles/1677693021-how-to-use-webhooks

type ChatwootPayload = {
  event?: string;
  id?: number | string;
  content?: string;
  message_type?: string;
  conversation?: { id?: number | string };
  sender?: { name?: string; email?: string };
  meta?: { sender?: { name?: string; email?: string } };
  changed_attributes?: unknown;
  current_status?: string;
};

const EVENT_TO_TRIGGER: Record<string, string> = {
  message_created: "message-created",
  conversation_created: "conversation-created",
  conversation_status_changed: "conversation-status-changed",
};

// La firma cubre el timestamp, pero hasta ahora nadie lo miraba: un webhook
// capturado se podía repetir para siempre y volver a disparar el flujo. Fuera
// de esta ventana la entrega se rechaza.
const MAX_SKEW_SECONDS = 600;

function readPayload(rawBody: string): ChatwootPayload {
  return JSON.parse(rawBody) as ChatwootPayload;
}

export const chatwootWebhook: IntegrationWebhookHandler = {
  verify(request, credentials) {
    const secret = credentials.CHATWOOT_WEBHOOK_SECRET;
    if (!secret) {
      return "webhook secret not configured";
    }
    const signature = request.headers.get("x-chatwoot-signature");
    const timestamp = request.headers.get("x-chatwoot-timestamp");
    if (!(signature && timestamp)) {
      return "missing signature";
    }
    const expected = createHmac("sha256", secret)
      .update(`${timestamp}.${request.rawBody}`)
      .digest();
    const received = Buffer.from(signature.trim().replace(/^sha256=/, ""), "hex");
    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      return "signature mismatch";
    }
    // Chatwoot firma con la hora de envío en segundos (algunas versiones en
    // milisegundos). Un valor que no sea numérico se deja pasar, como antes,
    // para no romper entregas válidas.
    const sentAtRaw = Number(timestamp);
    if (Number.isFinite(sentAtRaw) && sentAtRaw > 0) {
      const sentAt =
        sentAtRaw > 1e12 ? Math.floor(sentAtRaw / 1000) : Math.floor(sentAtRaw);
      const skew = Math.abs(Math.floor(Date.now() / 1000) - sentAt);
      if (skew > MAX_SKEW_SECONDS) {
        return "stale timestamp";
      }
    }
    return null;
  },

  parse(request) {
    const payload = readPayload(request.rawBody);
    const trigger = payload.event ? EVENT_TO_TRIGGER[payload.event] : undefined;
    if (!(trigger && payload.id !== undefined)) {
      return [];
    }
    // A "new message" trigger is about what the customer wrote, not our own replies.
    if (payload.event === "message_created" && payload.message_type !== "incoming") {
      return [];
    }
    const sender = payload.sender ?? payload.meta?.sender;
    const conversationId = String(payload.conversation?.id ?? "");
    const event: IntegrationWebhookEvent = {
      externalId: `${payload.event}:${String(payload.id)}`,
      trigger,
      data: {
        event: payload.event,
        eventId: String(payload.id),
        conversationId,
        ...(payload.content === undefined ? {} : { content: payload.content }),
        ...(payload.message_type === undefined ? {} : { messageType: payload.message_type }),
        ...(payload.current_status === undefined ? {} : { status: payload.current_status }),
        ...(sender?.name === undefined ? {} : { senderName: sender.name }),
        ...(sender?.email === undefined ? {} : { senderEmail: sender.email }),
      },
    };
    return [event];
  },
};
