// Falabella Seller Center API: https://developers.falabella.com/docs/getting-started
// Auth: every request is signed. The API key never travels: the signature is the
// HMAC-SHA256 of the request parameters sorted by name, sent as the Signature parameter.
// There is no sandbox: the environment is production only.
// The signature uses Web Crypto (lib/steps/signatures) so this file carries no
// Node modules, the same way dlocal, redsys and placetopay sign their steps.
import { hmacSha256Hex } from "@/lib/steps/signatures";

export const FALABELLA_BASE = "https://sellercenter-api.falabella.com/";

export const NOT_CONFIGURED_ERROR =
  "Falabella user ID or API key is not configured. Please add them in Project Integrations.";

type CredentialsLike = { FALABELLA_USER_ID?: string; FALABELLA_API_KEY?: string };

export function hasFalabellaCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.FALABELLA_USER_ID && credentials.FALABELLA_API_KEY);
}

export async function signParams(
  params: Record<string, string>,
  apiKey: string
): Promise<string> {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return hmacSha256Hex(new TextEncoder().encode(apiKey), payload);
}

export async function falabellaRequest(
  credentials: CredentialsLike,
  action: string,
  params: Record<string, string> = {},
  method: "GET" | "POST" = "GET"
): Promise<unknown> {
  const base: Record<string, string> = {
    Action: action,
    Format: "JSON",
    Timestamp: new Date().toISOString(),
    UserID: credentials.FALABELLA_USER_ID ?? "",
    Version: "1.0",
    ...params,
  };
  const signature = await signParams(base, credentials.FALABELLA_API_KEY ?? "");
  const payload = { ...base, Signature: signature };
  // UpdateStock va por POST con los parametros en el cuerpo; el resto por GET.
  const url = new URL(FALABELLA_BASE);
  if (method === "GET") {
    for (const [key, value] of Object.entries(payload)) {
      url.searchParams.set(key, value);
    }
  }
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(method === "POST"
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : {}),
    },
    ...(method === "POST" ? { body: new URLSearchParams(payload).toString() } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Falabella rejected the signature: check the user ID and API key");
    }
    throw new Error(`HTTP ${response.status}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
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

/** Falabella envuelve todo en SuccessResponse.Body o ErrorResponse. */
export function falabellaBody(raw: unknown): Json | null {
  const success = asObject(asObject(raw)?.SuccessResponse);
  return asObject(success?.Body);
}

export function falabellaError(raw: unknown): string {
  const error = asObject(asObject(raw)?.ErrorResponse);
  if (!error) {
    return "";
  }
  const head = asObject(error.Head) ?? {};
  const code = asString(head.ErrorCode);
  const message = asString(head.ErrorMessage);
  const detail = message || "Falabella devolvio un error sin detalle";
  return code ? `${detail} (${code})` : detail;
}

export type FalabellaOrder = {
  orderId: string;
  status: string;
  createdAt: string;
  customerName: string;
  price: number;
  itemsCount: number;
};

/** GetOrders devuelve Body.Orders.Order como lista (o un solo objeto). */
export function parseOrders(body: unknown): FalabellaOrder[] {
  const orders = asObject(asObject(body)?.Orders)?.Order;
  const list = Array.isArray(orders) ? orders : orders ? [orders] : [];
  return list.map((item) => {
    const order = asObject(item) ?? {};
    const items = asObject(order.Items)?.OrderItem;
    const addresses = asObject(order.Addresses);
    const shipping = asObject(addresses?.Shipping);
    const firstName = asString(shipping?.FirstName);
    const lastName = asString(shipping?.LastName);
    return {
      orderId: asString(order.OrderId) || String(order.OrderId ?? ""),
      status: asString(order.Status),
      createdAt: asString(order.CreatedAt),
      customerName: `${firstName} ${lastName}`.trim(),
      price: asNumber(order.Price),
      itemsCount: Array.isArray(items) ? items.length : items ? 1 : 0,
    };
  });
}

export type FalabellaOrderItem = {
  orderItemId: string;
  orderId: string;
  sku: string;
  name: string;
  quantity: number;
  price: number;
  status: string;
};

export function parseOrderItems(body: unknown): FalabellaOrderItem[] {
  const items = asObject(asObject(body)?.OrderItems)?.OrderItem;
  const list = Array.isArray(items) ? items : items ? [items] : [];
  return list.map((item) => {
    const entry = asObject(item) ?? {};
    return {
      orderItemId: asString(entry.OrderItemId) || String(entry.OrderItemId ?? ""),
      orderId: asString(entry.OrderId) || String(entry.OrderId ?? ""),
      sku: asString(entry.Sku) || asString(entry.SellerSku),
      name: asString(entry.Name),
      quantity: asNumber(entry.Quantity),
      price: asNumber(entry.PaidPrice) || asNumber(entry.Price),
      status: asString(entry.Status),
    };
  });
}
