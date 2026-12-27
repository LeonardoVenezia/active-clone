// Jumpseller API v1: https://github.com/Jumpseller/api-docs (OpenAPI 3.0.3)
// Auth: HTTP Basic with the account login as user and the auth token as password
// (Admin panel > Account), or OAuth 2.0 with a bearer token for apps.
export const JUMPSELLER_BASE = "https://api.jumpseller.com/v1";

export const NOT_CONFIGURED_ERROR =
  "Jumpseller login or auth token is not configured. Please add them in Project Integrations.";

type CredentialsLike = {
  JUMPSELLER_LOGIN?: string;
  JUMPSELLER_AUTH_TOKEN?: string;
};

export function hasJumpsellerCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.JUMPSELLER_LOGIN && credentials.JUMPSELLER_AUTH_TOKEN);
}

export async function jumpsellerRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  query?: Record<string, string | number | undefined>
): Promise<unknown> {
  const basic = Buffer.from(
    `${credentials.JUMPSELLER_LOGIN}:${credentials.JUMPSELLER_AUTH_TOKEN}`
  ).toString("base64");
  const url = new URL(`${JUMPSELLER_BASE}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Basic ${basic}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Invalid Jumpseller login or auth token");
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; error?: string };
      message = data.message ?? data.error ?? "";
    } catch {
      // Response was not JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  if (response.status === 204) return null;
  return response.json();
}
