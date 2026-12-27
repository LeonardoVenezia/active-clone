import type {
  IntegrationWebhookEvent,
  IntegrationWebhookHandler,
} from "../registry";

// https://learn.microsoft.com/graph/change-notifications-delivery-webhooks
// Graph no firma el cuerpo: se valida con el clientState que mandamos al crear
// la suscripción. Sólo pasan los avisos de esa conexión.

type GraphNotification = {
  subscriptionId?: string;
  clientState?: string;
  changeType?: string;
  resource?: string;
  resourceData?: { id?: string };
  subject?: string;
  from?: string;
  receivedAt?: string;
  preview?: string;
};

type GraphPayload = { value?: GraphNotification[] };

function readBody(rawBody: string): GraphPayload {
  try {
    return JSON.parse(rawBody) as GraphPayload;
  } catch {
    return {};
  }
}

export const microsoftWebhook: IntegrationWebhookHandler = {
  verify(request, _credentials, config) {
    const payload = readBody(request.rawBody);
    const expected = String(config?.subscriptionClientState ?? "");
    if (!expected) {
      return "connection has no subscription";
    }
    const items = payload.value ?? [];
    if (items.length === 0) {
      return "no notifications";
    }
    for (const item of items) {
      if (item.clientState !== expected) {
        return "clientState mismatch";
      }
    }
    return null;
  },

  parse(request) {
    const payload = readBody(request.rawBody);
    const events: IntegrationWebhookEvent[] = [];
    for (const item of payload.value ?? []) {
      const messageId = item.resourceData?.id;
      if (!(messageId && item.changeType === "created")) {
        continue;
      }
      events.push({
        // Un reintento de Graph repite subscriptionId + mensaje.
        externalId: `${item.subscriptionId ?? ""}:${messageId}`,
        trigger: "message-received",
        data: {
          messageId,
          subject: item.subject ?? "",
          from: item.from ?? "",
          receivedAt: item.receivedAt ?? "",
          preview: item.preview ?? "",
        },
      });
    }
    return events;
  },
};
