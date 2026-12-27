// Bsale API: https://docs.bsale.dev
// Auth: the access_token goes in the request header on every call.
export const BSALE_BASE = "https://api.bsale.io/v1";

export const NOT_CONFIGURED_ERROR =
  "Bsale access token is not configured. Please add it in Project Integrations.";

type CredentialsLike = { BSALE_ACCESS_TOKEN?: string };

export function hasBsaleCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.BSALE_ACCESS_TOKEN);
}

export async function bsaleRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT",
  path: string,
  query?: Record<string, string | number | undefined>
): Promise<unknown> {
  const url = new URL(`${BSALE_BASE}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, {
    method,
    headers: {
      access_token: credentials.BSALE_ACCESS_TOKEN ?? "",
      Accept: "application/json",
      "Content-Type": "application/json",
    },
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Invalid Bsale access token");
    let message = "";
    try {
      const data = (await response.json()) as { error?: string; message?: string };
      message = data.error ?? data.message ?? "";
    } catch {
      // Response was not JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

export type BsaleList<T> = { count?: number; limit?: number; offset?: number; items?: T[] };
