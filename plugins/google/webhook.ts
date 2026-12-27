import type {
  IntegrationWebhookEvent,
  IntegrationWebhookHandler,
} from "../registry";

// Google Calendar avisa por push sin cuerpo útil: el estado viene en los
// headers (X-Goog-*) y los eventos cambiados los resuelve la ruta que recibe
// el aviso, que es la que tiene el token para leer el calendario.

type CalendarChange = {
  eventId?: string;
  summary?: string;
  start?: string;
  end?: string;
  status?: string;
};

type CalendarPayload = { events?: CalendarChange[] };

function readBody(rawBody: string): CalendarPayload {
  try {
    return JSON.parse(rawBody) as CalendarPayload;
  } catch {
    return {};
  }
}

export const googleWebhook: IntegrationWebhookHandler = {
  verify(request, _credentials, config) {
    const channelId = request.headers.get("x-goog-channel-id") ?? "";
    const token = request.headers.get("x-goog-channel-token") ?? "";
    const expectedId = String(config?.calendarChannelId ?? "");
    const expectedToken = String(config?.calendarChannelToken ?? "");
    if (!(expectedId && expectedToken)) {
      return "connection has no calendar channel";
    }
    if (channelId !== expectedId || token !== expectedToken) {
      return "channel mismatch";
    }
    return null;
  },

  parse(request) {
    const payload = readBody(request.rawBody);
    const events: IntegrationWebhookEvent[] = [];
    for (const change of payload.events ?? []) {
      if (!change.eventId) {
        continue;
      }
      events.push({
        // Un mismo evento puede cambiar varias veces: la fecha de inicio
        // cambia con el evento, y el id repite en un reintento.
        externalId: `${change.eventId}:${change.status ?? ""}:${change.start ?? ""}`,
        trigger: "event-changed",
        data: {
          eventId: change.eventId,
          summary: change.summary ?? "",
          start: change.start ?? "",
          end: change.end ?? "",
          status: change.status ?? "confirmed",
        },
      });
    }
    return events;
  },
};
