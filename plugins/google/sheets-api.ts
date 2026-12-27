import "server-only";

import { oauthFetch } from "@/lib/oauth/api";
import type { IntegrationType } from "@/lib/types/integration";
import type { GoogleCredentials } from "./credentials";

export const SHEETS_API_URL = "https://sheets.googleapis.com/v4";

export const NOT_CONNECTED_ERROR =
  "Google no esta conectado. Conecta tu cuenta en Conexiones.";

export function sheetsFetch(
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
    `${SHEETS_API_URL}${path}`,
    init
  );
}

export function parseValues(raw: string | undefined): string[][] | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }
    return parsed.map((row) =>
      Array.isArray(row)
        ? row.map((cell) => String(cell ?? ""))
        : [String(row ?? "")]
    );
  } catch {
    return null;
  }
}
