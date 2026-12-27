// Chatwoot API: https://developers.chatwoot.com/api-reference/introduction
// Application API: per-user access token from Profile Settings, account id from the URL.
// Works the same on Chatwoot Cloud and on a self-hosted instance (base URL is a field).
import { assertOutboundUrl } from "@/lib/net/outbound-url";

export const DEFAULT_CHATWOOT_URL = "https://app.chatwoot.com";
export const NOT_CONFIGURED_ERROR =
  "Chatwoot URL, access token or account id is not configured. Please add them in Project Integrations.";

type Credentials = {
  CHATWOOT_BASE_URL?: string;
  CHATWOOT_API_TOKEN?: string;
  CHATWOOT_ACCOUNT_ID?: string;
};

export function hasChatwootCredentials(credentials: Credentials): boolean {
  return Boolean(credentials.CHATWOOT_API_TOKEN && credentials.CHATWOOT_ACCOUNT_ID);
}

export function chatwootBaseUrl(credentials: Credentials): string {
  const raw = (credentials.CHATWOOT_BASE_URL ?? "").trim() || DEFAULT_CHATWOOT_URL;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

export async function chatwootRequest(
  credentials: Credentials,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<unknown> {
  const accountId = (credentials.CHATWOOT_ACCOUNT_ID ?? "").trim();
  if (!hasChatwootCredentials(credentials) || !accountId) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }
  const url = assertOutboundUrl(
    `${chatwootBaseUrl(credentials)}/api/v1/accounts/${accountId}${path}`
  );
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      api_access_token: (credentials.CHATWOOT_API_TOKEN ?? "").trim(),
      Accept: "application/json",
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

  const raw = await response.text();
  let parsed: unknown = null;
  try {
    parsed = raw.length > 0 ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Chatwoot rechazó el token o la cuenta (HTTP ${response.status}).`);
    }
    const detail =
      parsed && typeof parsed === "object"
        ? String(
            (parsed as { error?: string; message?: string }).error ??
              (parsed as { message?: string }).message ??
              ""
          )
        : raw.slice(0, 300);
    throw new Error(detail || `HTTP ${response.status}`);
  }
  return parsed;
}

/** Profile of the token's user: the cheapest authenticated call, and it returns the account id. */
export async function chatwootProfile(credentials: Credentials): Promise<unknown> {
  const url = assertOutboundUrl(`${chatwootBaseUrl(credentials)}/api/v1/profile`);
  const response = await fetch(url, {
    headers: { api_access_token: (credentials.CHATWOOT_API_TOKEN ?? "").trim() },
  });
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? "Chatwoot rechazó el access token (HTTP 401)."
        : `HTTP ${response.status}`
    );
  }
  return response.json();
}
