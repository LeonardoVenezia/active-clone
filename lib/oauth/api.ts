import "server-only";

import { getIntegrationById, updateIntegration } from "@/lib/db/integrations";
import type { IntegrationType } from "@/lib/types/integration";
import { oauthApp } from "./apps";
import { refreshAccessToken } from "./tokens";

export type OAuthFetchResult =
  | { ok: true; data: unknown; status: number }
  | { ok: false; status: number; error: string };

type Init = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
};

/**
 * Calls a provider API with the connection's token. On a 401 it renews the
 * token once (saving the new pair) and retries, so a run does not fail just
 * because the access token aged out.
 */
export async function oauthFetch(
  integrationId: string | undefined,
  type: IntegrationType,
  credentials: { accessToken?: string; refreshToken?: string },
  url: string,
  init: Init = {}
): Promise<OAuthFetchResult> {
  let accessToken = credentials.accessToken;
  if (!accessToken) {
    return {
      ok: false,
      status: 0,
      error: "La conexión no tiene access token. Volvé a conectar la cuenta.",
    };
  }

  const call = (token: string) =>
    fetch(url, {
      method: init.method ?? "GET",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });

  let response = await call(accessToken);
  const app = oauthApp(type);
  if (
    response.status === 401 &&
    integrationId &&
    credentials.refreshToken &&
    app
  ) {
    try {
      const token = await refreshAccessToken(app, credentials.refreshToken);
      const integration = await getIntegrationById(integrationId);
      if (integration) {
        await updateIntegration(integrationId, integration.userId, {
          config: {
            ...integration.config,
            accessToken: token.accessToken,
            refreshToken: token.refreshToken ?? credentials.refreshToken,
            expiresAt: token.expiresAt,
          },
        });
      }
      accessToken = token.accessToken;
      response = await call(accessToken);
    } catch (error) {
      console.error("[OAuth] Renew on 401 failed:", error);
    }
  }

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const body = data as {
      error?: { message?: string } | string;
      message?: string;
    } | null;
    const detail =
      (typeof body?.error === "object" ? body?.error?.message : body?.error) ||
      body?.message ||
      `HTTP ${response.status}`;
    return { ok: false, status: response.status, error: String(detail) };
  }
  return { ok: true, data, status: response.status };
}
