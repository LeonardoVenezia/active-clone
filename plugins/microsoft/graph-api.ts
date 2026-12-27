import "server-only";

import { oauthFetch } from "@/lib/oauth/api";
import type { IntegrationType } from "@/lib/types/integration";
import type { MicrosoftCredentials } from "./credentials";

export const GRAPH_API_URL = "https://graph.microsoft.com/v1.0";

export const NOT_CONNECTED_ERROR =
  "Microsoft no esta conectado. Conecta tu cuenta en Conexiones.";

export function graphFetch(
  integrationId: string | undefined,
  credentials: MicrosoftCredentials,
  path: string,
  init: { method?: string; body?: unknown } = {}
) {
  return oauthFetch(
    integrationId,
    "microsoft" as IntegrationType,
    {
      accessToken: credentials.MICROSOFT_ACCESS_TOKEN,
      refreshToken: credentials.MICROSOFT_REFRESH_TOKEN,
    },
    `${GRAPH_API_URL}${path}`,
    init
  );
}

export function recipients(value?: string) {
  return (value ?? "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean)
    .map((address) => ({ emailAddress: { address } }));
}

type RawResult =
  | { ok: true; status: number; bytes: Uint8Array<ArrayBuffer>; contentType: string }
  | { ok: false; status: number; error: string };

/**
 * Llamada cruda para subir o bajar bytes: graphFetch habla JSON y OneDrive
 * necesita mandar y recibir binario. Renueva el token igual que oauthFetch.
 */
export async function graphRaw(
  integrationId: string | undefined,
  credentials: MicrosoftCredentials,
  path: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: Uint8Array<ArrayBuffer>;
  } = {}
): Promise<RawResult> {
  const token = credentials.MICROSOFT_ACCESS_TOKEN;
  if (!token) {
    return { ok: false, status: 0, error: NOT_CONNECTED_ERROR };
  }
  const response = await fetch(`${GRAPH_API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
      ...init.headers,
    },
    body: init.body ? new Blob([init.body]) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const text = await response.text();
    return {
      ok: false,
      status: response.status,
      error: text.slice(0, 500) || `HTTP ${response.status}`,
    };
  }
  return {
    ok: true,
    status: response.status,
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "application/octet-stream",
  };
}

export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = value.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let index = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = alphabet.indexOf(clean[i] ?? "A");
    const c1 = alphabet.indexOf(clean[i + 1] ?? "A");
    const c2 = alphabet.indexOf(clean[i + 2] ?? "A");
    const c3 = alphabet.indexOf(clean[i + 3] ?? "A");
    const chunk = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[index++] = (chunk >> 16) & 255;
    if (i + 2 < clean.length) {
      out[index++] = (chunk >> 8) & 255;
    }
    if (i + 3 < clean.length) {
      out[index++] = chunk & 255;
    }
  }
  return out.slice(0, index);
}

export function bytesToBase64(bytes: Uint8Array<ArrayBuffer>): string {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    out += alphabet[b0 >> 2];
    out += alphabet[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? alphabet[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? alphabet[b2 & 63] : "=";
  }
  return out;
}
