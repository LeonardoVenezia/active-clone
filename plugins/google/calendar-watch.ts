import "server-only";

import { randomBytes } from "node:crypto";
import {
  type DecryptedIntegration,
  getIntegrationsByType,
  updateIntegration,
} from "@/lib/db/integrations";
import type { GoogleCredentials } from "./credentials";
import { CALENDAR_API_URL, calendarFetch } from "./calendar-api";

// Google corta los canales de Calendar a los 7 días; se renuevan antes.
const CHANNEL_MINUTES = 6 * 24 * 60;
const RENEW_BEFORE_MS = 12 * 60 * 60 * 1000;

function baseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    "https://active-clone.vercel.app"
  ).replace(/\/$/, "");
}

export function calendarNotificationUrl(): string {
  return `${baseUrl()}/api/integrations/google/notifications`;
}

function credentialsOf(integration: DecryptedIntegration): GoogleCredentials {
  return {
    GOOGLE_ACCESS_TOKEN: String(integration.config.accessToken ?? ""),
    GOOGLE_REFRESH_TOKEN: String(integration.config.refreshToken ?? ""),
  };
}

function expirationIso(minutes: number): string {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

type WatchResponse = {
  id?: string;
  resourceId?: string;
  expiration?: string;
  error?: { message?: string };
};

/**
 * Deja la conexión de Google con un canal vivo de push para el calendario
 * principal. Necesita que el dominio del webhook esté verificado en el
 * proyecto de Google Cloud; si no lo está, Google rechaza el watch y acá se
 * devuelve false sin romper la conexión (las acciones siguen andando).
 */
export async function ensureCalendarWatch(
  integration: DecryptedIntegration
): Promise<boolean> {
  const credentials = credentialsOf(integration);
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return false;
  }
  const currentExpiry = Date.parse(
    String(integration.config.calendarChannelExpiresAt ?? "")
  );
  if (
    integration.config.calendarChannelId &&
    !Number.isNaN(currentExpiry) &&
    currentExpiry - RENEW_BEFORE_MS > Date.now()
  ) {
    return true;
  }

  const channelId = `instinct-cal-${randomBytes(8).toString("hex")}`;
  const channelToken = randomBytes(16).toString("hex");

  const result = await calendarFetch(
    integration.id,
    credentials,
    "/calendars/primary/events/watch",
    {
      method: "POST",
      body: {
        id: channelId,
        type: "web_hook",
        address: calendarNotificationUrl(),
        token: channelToken,
        params: { ttl: String(CHANNEL_MINUTES * 60) },
      },
    }
  );
  if (!result.ok) {
    console.error("[Google Calendar] No se pudo crear el canal:", result.error);
    return false;
  }
  const data = result.data as WatchResponse;
  await updateIntegration(integration.id, integration.userId, {
    config: {
      ...integration.config,
      calendarChannelId: data.id ?? channelId,
      calendarChannelToken: channelToken,
      calendarChannelExpiresAt: data.expiration
        ? new Date(Number(data.expiration)).toISOString()
        : expirationIso(CHANNEL_MINUTES),
      calendarLastCheckAt: new Date().toISOString(),
    },
  });
  return true;
}

/** Renueva (o crea) el canal de cada conexión de Google. */
export async function renewAllCalendarWatches(): Promise<{
  total: number;
  ok: number;
}> {
  const connections = await getIntegrationsByType("google");
  let ok = 0;
  for (const connection of connections) {
    if (await ensureCalendarWatch(connection)) {
      ok += 1;
    }
  }
  return { total: connections.length, ok };
}

/** Eventos que cambiaron desde la última vez, para el aviso de push. */
export async function changedEventsSince(
  integration: DecryptedIntegration
): Promise<{ eventId: string; summary: string; start: string; end: string; status: string }[]> {
  const credentials = credentialsOf(integration);
  const since = String(integration.config.calendarLastCheckAt ?? "");
  const updatedMin = since || new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const params = new URLSearchParams({
    updatedMin,
    showDeleted: "true",
    singleEvents: "true",
    maxResults: "50",
  });
  const result = await calendarFetch(
    integration.id,
    credentials,
    `/calendars/primary/events?${params.toString()}`
  );
  if (!result.ok) {
    return [];
  }
  const data = result.data as {
    items?: {
      id?: string;
      summary?: string;
      status?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }[];
  };
  return (data.items ?? []).map((event) => ({
    eventId: event.id ?? "",
    summary: event.summary ?? "",
    start: event.start?.dateTime ?? event.start?.date ?? "",
    end: event.end?.dateTime ?? event.end?.date ?? "",
    status: event.status ?? "confirmed",
  }));
}
