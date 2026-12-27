// Etsy Open API v3: https://developers.etsy.com/documentation/essentials/authentication
// Every request needs x-api-key with "keystring:shared_secret", not just the
// keystring. Endpoints with private data (orders, inventory) also need an
// OAuth 2.0 bearer token, and Etsy's access tokens last one hour, so they need
// the refresh flow; this plugin only covers the public endpoints.
export const ETSY_BASE = "https://openapi.etsy.com/v3/application";

export const NOT_CONFIGURED_ERROR =
  "Etsy keystring or shared secret is not configured. Please add them in Project Integrations.";

type CredentialsLike = {
  ETSY_KEYSTRING?: string;
  ETSY_SHARED_SECRET?: string;
};

export function hasEtsyCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.ETSY_KEYSTRING && credentials.ETSY_SHARED_SECRET);
}

/** Etsy pide las dos piezas en el mismo header, separadas por dos puntos. */
export function apiKeyHeader(credentials: CredentialsLike): string {
  return `${credentials.ETSY_KEYSTRING ?? ""}:${credentials.ETSY_SHARED_SECRET ?? ""}`;
}

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Los precios de Etsy v3 vienen como {amount, divisor, currency_code}. */
function money(value: unknown): { amount: number; currency: string } {
  const entry = asObject(value);
  if (!entry) {
    return { amount: asNumber(value), currency: "" };
  }
  const amount = asNumber(entry.amount);
  const divisor = asNumber(entry.divisor) || 100;
  return { amount: amount / divisor, currency: asString(entry.currency_code) };
}

export function etsyError(raw: unknown): string {
  const body = asObject(raw);
  if (!body) {
    return "";
  }
  const error = asString(body.error);
  const description = asString(body.error_description);
  if (error || description) {
    return description ? `${description} (${error})` : error;
  }
  const first = asObject(asArray(body.errors)[0]);
  if (first) {
    const message = asString(first.message);
    if (message) {
      return message;
    }
  }
  return asString(body.message);
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function etsyRequest(
  credentials: CredentialsLike,
  path: string,
  query: Record<string, string> = {}
): Promise<unknown> {
  if (!hasEtsyCredentials(credentials)) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }
  const url = new URL(`${ETSY_BASE}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value) {
      url.searchParams.set(key, value);
    }
  }
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "x-api-key": apiKeyHeader(credentials),
    },
    signal: AbortSignal.timeout(60_000),
  });
  const parsed = await readJson(response);
  if (!response.ok) {
    throw new Error(etsyError(parsed) || `HTTP ${response.status}`);
  }
  return parsed;
}

export function requireShopId(value: string | undefined): { shopId: string } | { error: string } {
  const shopId = (value ?? "").trim();
  if (!shopId) {
    return {
      error:
        "Falta el id de la tienda de Etsy. Se ve en la URL de la tienda o con /v3/application/shops?shop_name=...",
    };
  }
  if (!/^\d+$/.test(shopId)) {
    return { error: "El id de la tienda de Etsy es un numero" };
  }
  return { shopId };
}

export type EtsyListing = {
  listingId: string;
  title: string;
  state: string;
  price: number;
  currency: string;
  quantity: number;
  url: string;
};

function mapListing(item: unknown): EtsyListing {
  const entry = asObject(item) ?? {};
  const price = money(entry.price);
  return {
    listingId: asString(entry.listing_id) || String(entry.listing_id ?? ""),
    title: asString(entry.title),
    state: asString(entry.state),
    price: price.amount,
    currency: price.currency,
    quantity: asNumber(entry.quantity),
    url: asString(entry.url),
  };
}

export function parseListings(raw: unknown): EtsyListing[] {
  return asArray(asObject(raw)?.results).map(mapListing);
}

export function parseListing(raw: unknown): EtsyListing {
  return mapListing(raw);
}
