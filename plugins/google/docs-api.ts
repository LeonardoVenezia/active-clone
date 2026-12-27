import "server-only";

import { oauthFetch } from "@/lib/oauth/api";
import type { IntegrationType } from "@/lib/types/integration";
import type { GoogleCredentials } from "./credentials";

export const DOCS_API_URL = "https://docs.googleapis.com/v1";

export const NOT_CONNECTED_ERROR =
  "Google no esta conectado. Conecta tu cuenta en Conexiones.";

export const DOCS_SCOPE_ERROR =
  "La conexion de Google no tiene permiso de Docs. Reconecta la cuenta desde Conexiones para autorizarlo.";

export function docsFetch(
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
    `${DOCS_API_URL}${path}`,
    init
  );
}

/**
 * La conexion vieja (conectada antes de que existiera Docs) no tiene el scope:
 * Google contesta 403 con "insufficient authentication scopes". Traducirlo
 * evita que el usuario vea un 403 crudo, sin tapar el 403 real de permisos
 * sobre un documento que no esta compartido.
 */
export function docsError(status: number, message: string): string {
  const lower = (message ?? "").toLowerCase();
  if (
    status === 403 &&
    (lower.includes("insufficient") ||
      lower.includes("scope") ||
      lower.includes("permission_denied"))
  ) {
    return DOCS_SCOPE_ERROR;
  }
  if (status === 404) {
    return "No encontre el documento. Revisa el ID o que la cuenta conectada tenga acceso.";
  }
  return message || `HTTP ${status}`;
}
