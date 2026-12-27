import "server-only";

import { getIntegrationById, updateIntegration } from "@/lib/db/integrations";
import { oauthFetch } from "@/lib/oauth/api";
import { oauthApp } from "@/lib/oauth/apps";
import { refreshAccessToken } from "@/lib/oauth/tokens";
import type { IntegrationType } from "@/lib/types/integration";
import type { GoogleCredentials } from "./credentials";

export const DRIVE_API_URL = "https://www.googleapis.com/drive/v3";
export const DRIVE_UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3";

export function driveJson(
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
    `${DRIVE_API_URL}${path}`,
    init
  );
}

type RawResult =
  | { ok: true; status: number; bytes: Uint8Array<ArrayBuffer>; contentType: string }
  | { ok: false; status: number; error: string };

/**
 * Llamada cruda para subir o bajar bytes: oauthFetch habla JSON, y Drive
 * necesita mandar y recibir binario. Renueva el token igual que oauthFetch.
 */
export async function driveRaw(
  integrationId: string | undefined,
  credentials: GoogleCredentials,
  url: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: Uint8Array<ArrayBuffer>;
  } = {}
): Promise<RawResult> {
  let token = credentials.GOOGLE_ACCESS_TOKEN;
  if (!token) {
    return { ok: false, status: 0, error: "Google no esta conectado." };
  }
  const call = (accessToken: string) =>
    fetch(url, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${accessToken}`, ...init.headers },
      body: init.body ? new Blob([init.body]) : undefined,
      signal: AbortSignal.timeout(60_000),
    });

  let response = await call(token);
  const app = oauthApp("google");
  if (response.status === 401 && integrationId && credentials.GOOGLE_REFRESH_TOKEN && app) {
    try {
      const renewed = await refreshAccessToken(app, credentials.GOOGLE_REFRESH_TOKEN);
      const integration = await getIntegrationById(integrationId);
      if (integration) {
        await updateIntegration(integrationId, integration.userId, {
          config: {
            ...integration.config,
            accessToken: renewed.accessToken,
            refreshToken: renewed.refreshToken ?? credentials.GOOGLE_REFRESH_TOKEN,
            expiresAt: renewed.expiresAt,
          },
        });
      }
      token = renewed.accessToken;
      response = await call(token);
    } catch (error) {
      console.error("[Drive] Token renew failed:", error);
    }
  }

  if (!response.ok) {
    const text = await response.text();
    return { ok: false, status: response.status, error: text.slice(0, 500) || `HTTP ${response.status}` };
  }
  return {
    ok: true,
    status: response.status,
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "application/octet-stream",
  };
}

/** base64 -> bytes, para subir lo que devuelve otro paso (un adjunto, por ejemplo). */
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
