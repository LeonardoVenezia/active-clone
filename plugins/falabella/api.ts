// Falabella Seller Center API: https://developers.falabella.com/docs/getting-started
// Auth: every request is signed. The API key never travels: the signature is the
// HMAC-SHA256 of the request parameters sorted by name, sent as the Signature parameter.
// There is no sandbox: the environment is production only.
import { createHmac } from "node:crypto";

export const FALABELLA_BASE = "https://sellercenter-api.falabella.com/";

export const NOT_CONFIGURED_ERROR =
  "Falabella user ID or API key is not configured. Please add them in Project Integrations.";

type CredentialsLike = { FALABELLA_USER_ID?: string; FALABELLA_API_KEY?: string };

export function hasFalabellaCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.FALABELLA_USER_ID && credentials.FALABELLA_API_KEY);
}

export function signParams(params: Record<string, string>, apiKey: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHmac("sha256", apiKey).update(payload).digest("hex");
}

export async function falabellaRequest(
  credentials: CredentialsLike,
  action: string,
  params: Record<string, string> = {}
): Promise<unknown> {
  const base: Record<string, string> = {
    Action: action,
    Format: "JSON",
    Timestamp: new Date().toISOString(),
    UserID: credentials.FALABELLA_USER_ID ?? "",
    Version: "1.0",
    ...params,
  };
  const signature = signParams(base, credentials.FALABELLA_API_KEY ?? "");
  const url = new URL(FALABELLA_BASE);
  for (const [key, value] of Object.entries({ ...base, Signature: signature })) {
    url.searchParams.set(key, value);
  }
  const response = await fetch(url, { method: "GET", headers: { Accept: "application/json" } });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Falabella rejected the signature: check the user ID and API key");
    }
    throw new Error(`HTTP ${response.status}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
