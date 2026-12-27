// Amazon Selling Partner API (SP-API).
// Auth: the refresh token is exchanged for an LWA access token that lasts an
// hour (POST https://api.amazon.com/auth/o2/token). Each request then carries
// x-amz-access-token and an AWS Signature Version 4 header (service
// execute-api). The signature uses Web Crypto from lib/steps/signatures, so
// this file has no Node modules.
// There is no public sandbox: the credentials come from a real seller account
// with an app registered in Seller Central.
import { hmacSha256, sha256Hex } from "@/lib/steps/signatures";

export const LWA_TOKEN_URL = "https://api.amazon.com/auth/o2/token";

export const NOT_CONFIGURED_ERROR =
  "Amazon SP-API credentials are not configured. Add the refresh token, the LWA app and the AWS keys in Project Integrations.";

export const REGIONS = {
  na: { host: "sellingpartnerapi-na.amazon.com", region: "us-east-1" },
  eu: { host: "sellingpartnerapi-eu.amazon.com", region: "eu-west-1" },
  fe: { host: "sellingpartnerapi-fe.amazon.com", region: "us-west-2" },
} as const;

export type AmazonRegion = keyof typeof REGIONS;

type CredentialsLike = {
  AMAZON_REFRESH_TOKEN?: string;
  AMAZON_LWA_CLIENT_ID?: string;
  AMAZON_LWA_CLIENT_SECRET?: string;
  AMAZON_AWS_ACCESS_KEY?: string;
  AMAZON_AWS_SECRET_KEY?: string;
  AMAZON_REGION?: string;
};

const REQUIRED: (keyof CredentialsLike)[] = [
  "AMAZON_REFRESH_TOKEN",
  "AMAZON_LWA_CLIENT_ID",
  "AMAZON_LWA_CLIENT_SECRET",
  "AMAZON_AWS_ACCESS_KEY",
  "AMAZON_AWS_SECRET_KEY",
];

export function hasAmazonCredentials(credentials: CredentialsLike): boolean {
  return REQUIRED.every((key) => Boolean(credentials[key]));
}

export function resolveRegion(value: string | undefined): AmazonRegion {
  const key = (value ?? "").trim().toLowerCase();
  return key === "eu" || key === "fe" ? key : "na";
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

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

/** RFC 3986: encodeURIComponent deja libres !'()* y AWS no los acepta. */
export function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export function canonicalQueryString(query: Record<string, string>): string {
  return Object.keys(query)
    .sort()
    .map((key) => `${encodeRfc3986(key)}=${encodeRfc3986(query[key])}`)
    .join("&");
}

export type SignedRequest = {
  authorization: string;
  amzdate: string;
};

/**
 * AWS Signature Version 4 para SP-API. Se firman host y x-amz-date; el token
 * de LWA viaja aparte en x-amz-access-token.
 */
export async function signRequest(params: {
  method: "GET" | "POST";
  path: string;
  query?: Record<string, string>;
  host: string;
  region: string;
  accessKeyId: string;
  secretKey: string;
  payload?: string;
  at?: Date;
}): Promise<SignedRequest> {
  const at = params.at ?? new Date();
  const amzdate = at.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const datestamp = amzdate.slice(0, 8);
  const payload = params.payload ?? "";
  const canonicalRequest = [
    params.method,
    params.path,
    canonicalQueryString(params.query ?? {}),
    `host:${params.host}\nx-amz-date:${amzdate}\n`,
    "host;x-amz-date",
    await sha256Hex(payload),
  ].join("\n");
  const scope = `${datestamp}/${params.region}/execute-api/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzdate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join("\n");
  const kDate = await hmacSha256(bytes(`AWS4${params.secretKey}`), datestamp);
  const kRegion = await hmacSha256(kDate, params.region);
  const kService = await hmacSha256(kRegion, "execute-api");
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex(await hmacSha256(kSigning, stringToSign));
  return {
    authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${scope}, SignedHeaders=host;x-amz-date, Signature=${signature}`,
    amzdate,
  };
}

/** Los errores de SP-API vienen como {errors: [{code, message, details}]}. */
export function amazonError(raw: unknown): string {
  const body = asObject(raw);
  const first = asObject(asArray(body?.errors)[0]);
  if (!first) {
    return "";
  }
  const code = asString(first.code);
  const message = asString(first.message);
  const details = asString(first.details);
  const text = details ? `${message}: ${details}` : message;
  return code ? `${text} (${code})` : text;
}

function translateAmazonError(code: string, message: string): string {
  switch (code) {
    case "Unauthorized":
      return "Amazon rechazo el token: revisa el refresh token y que la app este autorizada en Seller Central";
    case "InvalidSignature":
      return "La firma AWS no coincide: revisa las claves y la region";
    case "AccessDenied":
      return `La app no tiene permiso para esta operacion (${message})`;
    case "QuotaExceeded":
      return "Amazon corto el pedido por limite de requests: espera y reintenta";
    case "InvalidInput":
      return `Amazon rechazo un parametro (${message})`;
    default:
      return message;
  }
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

let cachedToken: { key: string; token: string; expiresAt: number } | null = null;

export async function lwaToken(credentials: CredentialsLike): Promise<string> {
  if (!hasAmazonCredentials(credentials)) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }
  const key = `${credentials.AMAZON_LWA_CLIENT_ID}:${credentials.AMAZON_REFRESH_TOKEN}`;
  if (cachedToken && cachedToken.key === key && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }
  const response = await fetch(LWA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: credentials.AMAZON_REFRESH_TOKEN ?? "",
      client_id: credentials.AMAZON_LWA_CLIENT_ID ?? "",
      client_secret: credentials.AMAZON_LWA_CLIENT_SECRET ?? "",
    }).toString(),
    signal: AbortSignal.timeout(60_000),
  });
  const parsed = await readJson(response);
  const body = asObject(parsed) ?? {};
  if (!response.ok) {
    const detail = asString(body.error_description) || asString(body.error);
    throw new Error(
      detail
        ? `Amazon rechazo el refresh token: ${detail}`
        : `Amazon rechazo el refresh token (HTTP ${response.status})`
    );
  }
  const token = asString(body.access_token);
  if (!token) {
    throw new Error("Amazon no devolvio access_token");
  }
  const expiresIn = asNumber(body.expires_in) || 3600;
  // Se guarda con un minuto de margen para no usarlo vencido.
  cachedToken = { key, token, expiresAt: Date.now() + (expiresIn - 60) * 1000 };
  return token;
}

export async function spRequest(
  credentials: CredentialsLike,
  path: string,
  query: Record<string, string> = {}
): Promise<unknown> {
  const regionKey = resolveRegion(credentials.AMAZON_REGION);
  const { host, region } = REGIONS[regionKey];
  const token = await lwaToken(credentials);
  const signed = await signRequest({
    method: "GET",
    path,
    query,
    host,
    region,
    accessKeyId: credentials.AMAZON_AWS_ACCESS_KEY ?? "",
    secretKey: credentials.AMAZON_AWS_SECRET_KEY ?? "",
  });
  const url = new URL(`https://${host}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value) {
      url.searchParams.set(key, value);
    }
  }
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      host,
      "x-amz-date": signed.amzdate,
      "x-amz-access-token": token,
      Authorization: signed.authorization,
      "User-Agent": "active-clone/1.0 (Language=TypeScript)",
    },
    signal: AbortSignal.timeout(120_000),
  });
  const parsed = await readJson(response);
  if (!response.ok) {
    const first = asObject(asArray(asObject(parsed)?.errors)[0]);
    const code = asString(first?.code);
    const message = asString(first?.message);
    if (code) {
      throw new Error(translateAmazonError(code, amazonError(parsed)));
    }
    throw new Error(amazonError(parsed) || `HTTP ${response.status}`);
  }
  return parsed;
}

/* ------------------------------- Pedidos ------------------------------- */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/;

/** Amazon pide ISO 8601; si viene solo la fecha se completa a medianoche UTC. */
export function normalizeIsoDate(value: string): string | null {
  const trimmed = value.trim();
  if (!ISO_DATE.test(trimmed)) {
    return null;
  }
  return trimmed.length === 10 ? `${trimmed}T00:00:00Z` : trimmed;
}

export type OrdersQueryInput = {
  marketplaceIds?: string;
  createdAfter?: string;
  createdBefore?: string;
  orderStatuses?: string;
  maxResults?: string;
};

export function buildOrdersQuery(
  input: OrdersQueryInput
): { query: Record<string, string> } | { error: string } {
  const marketplaceIds = (input.marketplaceIds ?? "").trim();
  if (!marketplaceIds) {
    return {
      error:
        "Falta el marketplace (por ejemplo ATVPDKIKX0DER para Estados Unidos, MLA para Argentina)",
    };
  }
  const query: Record<string, string> = { MarketplaceIds: marketplaceIds };
  const createdAfter = (input.createdAfter ?? "").trim();
  if (createdAfter) {
    const normalized = normalizeIsoDate(createdAfter);
    if (!normalized) {
      return { error: "CreatedAfter tiene que ser una fecha ISO 8601, por ejemplo 2026-12-01" };
    }
    query.CreatedAfter = normalized;
  }
  const createdBefore = (input.createdBefore ?? "").trim();
  if (createdBefore) {
    const normalized = normalizeIsoDate(createdBefore);
    if (!normalized) {
      return { error: "CreatedBefore tiene que ser una fecha ISO 8601, por ejemplo 2026-12-27" };
    }
    query.CreatedBefore = normalized;
  }
  const orderStatuses = (input.orderStatuses ?? "").trim();
  if (orderStatuses) {
    query.OrderStatuses = orderStatuses;
  }
  const maxResults = Number(input.maxResults);
  if (maxResults > 0) {
    query.MaxResultsPerPage = String(Math.min(100, Math.floor(maxResults)));
  }
  return { query };
}

export type AmazonOrder = {
  amazonOrderId: string;
  status: string;
  purchaseDate: string;
  orderTotal: number;
  currency: string;
  marketplaceId: string;
  itemsShipped: number;
  itemsUnshipped: number;
};

function mapOrder(item: unknown): AmazonOrder {
  const order = asObject(item) ?? {};
  const total = asObject(order.OrderTotal) ?? {};
  return {
    amazonOrderId: asString(order.AmazonOrderId),
    status: asString(order.OrderStatus),
    purchaseDate: asString(order.PurchaseDate),
    orderTotal: asNumber(total.Amount),
    currency: asString(total.CurrencyCode),
    marketplaceId: asString(order.MarketplaceId),
    itemsShipped: asNumber(order.NumberOfItemsShipped),
    itemsUnshipped: asNumber(order.NumberOfItemsUnshipped),
  };
}

export function parseOrders(raw: unknown): AmazonOrder[] {
  const payload = asObject(asObject(raw)?.payload);
  return asArray(payload?.Orders).map(mapOrder);
}

/** El detalle de un pedido viene en payload, sin la lista Orders. */
export function parseOrder(raw: unknown): AmazonOrder {
  return mapOrder(asObject(asObject(raw)?.payload) ?? {});
}

export type AmazonOrderItem = {
  asin: string;
  sku: string;
  title: string;
  quantity: number;
  price: number;
  currency: string;
};

export function parseOrderItems(raw: unknown): AmazonOrderItem[] {
  const payload = asObject(asObject(raw)?.payload);
  return asArray(payload?.OrderItems).map((item) => {
    const entry = asObject(item) ?? {};
    const price = asObject(entry.ItemPrice) ?? {};
    return {
      asin: asString(entry.ASIN),
      sku: asString(entry.SellerSKU),
      title: asString(entry.Title),
      quantity: asNumber(entry.QuantityOrdered),
      price: asNumber(price.Amount),
      currency: asString(price.CurrencyCode),
    };
  });
}

/* -------------------------------- Stock -------------------------------- */

export type AmazonInventory = {
  asin: string;
  sku: string;
  productName: string;
  totalQuantity: number;
  fulfillable: number;
  inbound: number;
};

export function parseInventory(raw: unknown): AmazonInventory[] {
  const payload = asObject(asObject(raw)?.payload);
  return asArray(payload?.inventorySummaries).map((item) => {
    const entry = asObject(item) ?? {};
    const details = asObject(entry.inventoryDetails) ?? {};
    return {
      asin: asString(entry.asin),
      sku: asString(entry.sellerSku),
      productName: asString(entry.productName),
      totalQuantity: asNumber(entry.totalQuantity),
      fulfillable: asNumber(details.fulfillableQuantity),
      inbound: asNumber(details.inboundWorkingQuantity),
    };
  });
}

export function buildInventoryQuery(input: {
  marketplaceId?: string;
  skus?: string;
}): { query: Record<string, string> } | { error: string } {
  const marketplaceId = (input.marketplaceId ?? "").trim();
  if (!marketplaceId) {
    return { error: "Falta el marketplace (por ejemplo ATVPDKIKX0DER)" };
  }
  const query: Record<string, string> = {
    details: "true",
    granularityType: "Marketplace",
    granularityId: marketplaceId,
    marketplaceIds: marketplaceId,
  };
  const skus = (input.skus ?? "").trim();
  if (skus) {
    query.sellerSkus = skus;
  }
  return { query };
}
