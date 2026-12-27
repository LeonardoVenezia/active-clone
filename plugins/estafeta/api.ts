// Estafeta by Encamino: https://estafeta.encamino.com/docs
// Auth: HTTP Basic with the Encamino API key and secret. Two environments share the
// same routes: production consumes balance, stage is free and its labels are not valid.
export const ENCAMINO_PROD_BASE = "https://estafeta.api.encamino.com/api";
export const ENCAMINO_STAGE_BASE = "https://stage.estafeta.api.encamino.com/api";

export const NOT_CONFIGURED_ERROR =
  "Encamino API key or secret is not configured. Please add them in Project Integrations.";

type CredentialsLike = { ENCAMINO_API_KEY?: string; ENCAMINO_SECRET_KEY?: string; ENCAMINO_ENVIRONMENT?: string };

export function hasEstafetaCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.ENCAMINO_API_KEY && credentials.ENCAMINO_SECRET_KEY);
}

export function encaminoBase(credentials: CredentialsLike): string {
  return credentials.ENCAMINO_ENVIRONMENT === "production" ? ENCAMINO_PROD_BASE : ENCAMINO_STAGE_BASE;
}

export async function encaminoRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST",
  path: string,
  body?: unknown
): Promise<unknown> {
  const basic = Buffer.from(`${credentials.ENCAMINO_API_KEY}:${credentials.ENCAMINO_SECRET_KEY}`).toString("base64");
  const response = await fetch(`${encaminoBase(credentials)}${path}`, {
    method,
    headers: { Authorization: `Basic ${basic}`, Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error("Invalid Encamino API key or secret");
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
