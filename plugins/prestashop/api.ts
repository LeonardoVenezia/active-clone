// PrestaShop webservice: https://devdocs.prestashop-project.org/9/webservice/
// Auth: the webservice key goes as the basic-auth username, with no password.
// The webservice answers XML by default; output_format=JSON and Accept: application/json
// make it answer JSON, which is what these steps read.
import { assertOutboundUrl } from "@/lib/net/outbound-url";

export const NOT_CONFIGURED_ERROR =
  "PrestaShop store URL or webservice key is not configured. Please add them in Project Integrations.";

type CredentialsLike = { PRESTASHOP_STORE_URL?: string; PRESTASHOP_WS_KEY?: string };

export function hasPrestashopCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.PRESTASHOP_STORE_URL && credentials.PRESTASHOP_WS_KEY);
}

function apiBase(storeUrl: string): string {
  const trimmed = storeUrl.trim().replace(/\/+$/, "");
  return `${trimmed}/api`;
}

export async function prestashopRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT",
  path: string,
  query?: Record<string, string | number | undefined>,
  body?: unknown
): Promise<unknown> {
  const url = assertOutboundUrl(
    `${apiBase(credentials.PRESTASHOP_STORE_URL ?? "")}${path}`
  );
  url.searchParams.set("output_format", "JSON");
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  const auth = Buffer.from(`${credentials.PRESTASHOP_WS_KEY}:`).toString("base64");
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Invalid PrestaShop webservice key, or the key lacks permission for this resource");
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
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/** The webservice wraps every collection as { orders: [ ... ] } or { orders: { order: [...] } }. */
export function unwrapCollection<T>(data: unknown, name: string): T[] {
  const root = (data as Record<string, unknown> | null)?.[name];
  if (Array.isArray(root)) return root as T[];
  const nested = (root as Record<string, unknown> | undefined)?.[name.replace(/s$/, "")];
  if (Array.isArray(nested)) return nested as T[];
  if (nested) return [nested as T];
  if (root) return [root as T];
  return [];
}
