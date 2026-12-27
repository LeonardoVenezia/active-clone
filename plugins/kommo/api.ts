// Kommo (ex amoCRM) API v4: https://developers.kommo.com/
// Auth: private integration with a long-lived token, sent as a Bearer token.
// Every request goes to the workspace's own subdomain: https://{subdomain}.kommo.com/api/v4/
// Rate limit: 7 requests per second per account.
export const NOT_CONFIGURED_ERROR =
  "Kommo subdomain or token is not configured. Please add them in Project Integrations.";

type Credentials = { KOMMO_SUBDOMAIN?: string; KOMMO_TOKEN?: string };

export function hasKommoCredentials(credentials: Credentials): boolean {
  return Boolean(credentials.KOMMO_SUBDOMAIN && credentials.KOMMO_TOKEN);
}

export function kommoBaseUrl(credentials: Credentials): string {
  const raw = (credentials.KOMMO_SUBDOMAIN ?? "").trim().toLowerCase();
  // Accept "acme" or "acme.kommo.com"; the API always lives on the subdomain.
  const subdomain = raw
    .replace(/^https?:\/\//, "")
    .replace(/\.kommo\.com.*$/, "")
    .replace(/\/.*$/, "");
  return `https://${subdomain}.kommo.com/api/v4`;
}

type KommoErrorBody = {
  title?: string;
  detail?: string;
  status?: number;
  "validation-errors"?: Array<{
    errors?: Array<{ code?: string; path?: string; detail?: string }>;
  }>;
  errors?: Array<{ code?: number | string; message?: string }>;
};

function errorMessage(status: number, body: KommoErrorBody | string): string {
  if (typeof body === "string") {
    const text = body.trim();
    return text ? `HTTP ${status}: ${text.slice(0, 200)}` : `HTTP ${status}`;
  }
  const validation = (body["validation-errors"] ?? [])
    .flatMap((group) => group.errors ?? [])
    .map((error) => `${error.path ?? ""} ${error.detail ?? error.code ?? ""}`.trim())
    .filter(Boolean)
    .join(" | ");
  const plain = (body.errors ?? [])
    .map((error) => error.message ?? String(error.code ?? ""))
    .filter(Boolean)
    .join(" | ");
  const detail = validation || plain || body.detail || body.title || "";
  return detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`;
}

export async function kommoRequest(
  credentials: Credentials,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<unknown> {
  const url = `${kommoBaseUrl(credentials)}${path}`;
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${(credentials.KOMMO_TOKEN ?? "").trim()}`,
      Accept: "application/json",
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

  const raw = await response.text();
  let parsed: unknown = raw;
  try {
    parsed = raw.length > 0 ? JSON.parse(raw) : null;
  } catch {
    // Kommo answers 204 with an empty body on some deletes.
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Kommo rechazó el token (HTTP 401). Puede estar vencido o revocado.");
    }
    if (response.status === 402) {
      throw new Error("Kommo pide suscripción activa para esta cuenta (HTTP 402).");
    }
    if (response.status === 429) {
      throw new Error("Kommo cortó por límite de requests (7 por segundo). Reintentá en un momento.");
    }
    throw new Error(errorMessage(response.status, parsed as KommoErrorBody | string));
  }
  return parsed;
}

/** Kommo takes contact fields as custom_fields_values, not as flat keys. */
export function contactField(code: "EMAIL" | "PHONE" | "POSITION", value: string) {
  return { field_code: code, values: [{ value, enum_code: "WORK" }] };
}
