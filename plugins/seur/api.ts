// SEUR API pública (PIC): manual "API Pública de SEUR".
// Auth: OAuth2 client credentials against /pic_token with Client ID and Secret,
// then a Bearer token on every call. Preproduction host is the one the manual uses;
// the production host appears in the manual examples as pic-pro.apicast.seur.io.
export const SEUR_PRE_HOST = "https://servicios.apipre.seur.io";
export const SEUR_PROD_HOST = "https://pic-pro.apicast.seur.io";

export const NOT_CONFIGURED_ERROR =
  "SEUR client ID or client secret is not configured. Please add them in Project Integrations.";

type CredentialsLike = { SEUR_CLIENT_ID?: string; SEUR_CLIENT_SECRET?: string; SEUR_ENVIRONMENT?: string };

export function hasSeurCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.SEUR_CLIENT_ID && credentials.SEUR_CLIENT_SECRET);
}

export function seurHost(credentials: CredentialsLike): string {
  return credentials.SEUR_ENVIRONMENT === "production" ? SEUR_PROD_HOST : SEUR_PRE_HOST;
}

export async function seurToken(credentials: CredentialsLike): Promise<string> {
  const host = seurHost(credentials);
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: credentials.SEUR_CLIENT_ID ?? "",
    client_secret: credentials.SEUR_CLIENT_SECRET ?? "",
  });
  const response = await fetch(`${host}/pic_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  if (!response.ok) throw new Error("Invalid SEUR client ID or secret");
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("SEUR did not return an access token");
  return data.access_token;
}

export async function seurRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  query?: Record<string, string | undefined>
): Promise<unknown> {
  const token = await seurToken(credentials);
  const url = new URL(`${seurHost(credentials)}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value) url.searchParams.set(key, value);
  }
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error("SEUR rejected the token or the credentials");
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; error?: string };
      message = data.message ?? data.error ?? "";
    } catch {
      // Response was not JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}
