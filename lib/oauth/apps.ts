import "server-only";

import type { IntegrationType } from "@/lib/types/integration";

/**
 * Apps that connect with our own OAuth client instead of Composio. Each entry
 * names the provider and the exact scopes the app needs; nothing broader.
 * Google scopes are the granular ones (drive.file instead of drive) so the
 * consent screen asks for as little as possible.
 */
export type OAuthProvider = "google" | "microsoft";

export type OAuthApp = {
  provider: OAuthProvider;
  scopes: string[];
};

export const OAUTH_APPS: Partial<Record<IntegrationType, OAuthApp>> = {
  // Una conexion por proveedor: el cliente no tecnico hace un clic y autoriza
  // una vez. Todos estos scopes son no restringidos, sin auditoria.
  google: {
    provider: "google",
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/calendar",
      "https://www.googleapis.com/auth/drive.file",
      // Docs: sensible, no restringido. Sin auditoria; el usuario ve el permiso
      // en la pantalla de consentimiento como "Ver, editar y crear tus documentos".
      "https://www.googleapis.com/auth/documents",
    ],
  },
  microsoft: {
    provider: "microsoft",
    scopes: [
      "offline_access",
      "User.Read",
      "Mail.Read",
      "Mail.Send",
      "Calendars.ReadWrite",
      "Files.ReadWrite",
    ],
  },
};

export function oauthApp(type: string): OAuthApp | null {
  return OAUTH_APPS[type as IntegrationType] ?? null;
}

const MICROSOFT_TENANT = process.env.MICROSOFT_OAUTH_TENANT || "common";

export type ClientCredentials = { clientId: string; clientSecret: string };

/**
 * Our own OAuth client per provider. Google falls back to the sign-in client
 * already configured in the project so the integration works as soon as the
 * redirect URI and scopes are registered on it.
 */
export function appCredentials(provider: OAuthProvider): ClientCredentials | null {
  if (provider === "google") {
    // Cliente propio de las integraciones. No se reusa el del login: si falta,
    // conviene el error claro de "falta el cliente OAuth" y no un
    // redirect_uri_mismatch que manda a buscar en el lugar equivocado.
    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  }
  const clientId = process.env.MICROSOFT_OAUTH_CLIENT_ID;
  const clientSecret = process.env.MICROSOFT_OAUTH_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function authorizeUrl(provider: OAuthProvider): string {
  return provider === "google"
    ? "https://accounts.google.com/o/oauth2/v2/auth"
    : `https://login.microsoftonline.com/${MICROSOFT_TENANT}/oauth2/v2.0/authorize`;
}

export function tokenUrl(provider: OAuthProvider): string {
  return provider === "google"
    ? "https://oauth2.googleapis.com/token"
    : `https://login.microsoftonline.com/${MICROSOFT_TENANT}/oauth2/v2.0/token`;
}

/** Missing-env message shown instead of a broken connect button. */
export function notConfiguredMessage(provider: OAuthProvider): string {
  return provider === "google"
    ? "Falta el cliente OAuth de Google en el servidor (GOOGLE_OAUTH_CLIENT_ID y GOOGLE_OAUTH_CLIENT_SECRET)."
    : "Falta el cliente OAuth de Microsoft en el servidor (MICROSOFT_OAUTH_CLIENT_ID y MICROSOFT_OAUTH_CLIENT_SECRET).";
}
