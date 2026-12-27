import "server-only";

import { oauthFetch } from "@/lib/oauth/api";
import type { IntegrationType } from "@/lib/types/integration";
import type { GoogleCredentials } from "./credentials";

export const CALENDAR_API_URL = "https://www.googleapis.com/calendar/v3";

export const NOT_CONNECTED_ERROR =
  "Google no esta conectado. Conecta tu cuenta en Conexiones.";

export function calendarFetch(
  integrationId: string | undefined,
  credentials: GoogleCredentials,
  path: string,
  init: { method?: string; body?: unknown } = {}
) {
  return oauthFetch(
    integrationId,
    "google" as IntegrationType,
    {
      accessToken: credentials.GOOGLE_ACCESS_TOKEN,
      refreshToken: credentials.GOOGLE_REFRESH_TOKEN,
    },
    `${CALENDAR_API_URL}${path}`,
    init
  );
}

/** Una fecha suelta (YYYY-MM-DD) es un evento de todo el día. */
export function toEventTime(value: string, timeZone?: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { date: value };
  }
  return { dateTime: value, ...(timeZone ? { timeZone } : {}) };
}

export function calendarIdOf(value?: string): string {
  return encodeURIComponent(value && value.trim() ? value.trim() : "primary");
}
