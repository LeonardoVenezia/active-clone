// WooCommerce REST API v3: {tienda}/wp-json/wc/v3
// Auth: consumer key + consumer secret (WooCommerce, Ajustes, Avanzado, API
// REST) por Basic auth sobre HTTPS. Se generan y se revocan desde la tienda.
export const NOT_CONFIGURED_ERROR =
  "WooCommerce is not configured. Add the store URL, the consumer key and the consumer secret.";

type CredentialsLike = {
  WOOCOMMERCE_STORE_URL?: string;
  WOOCOMMERCE_CONSUMER_KEY?: string;
  WOOCOMMERCE_CONSUMER_SECRET?: string;
};

export const ORDER_STATUSES = [
  "pending",
  "processing",
  "on-hold",
  "completed",
  "cancelled",
  "refunded",
  "failed",
] as const;

export function hasWooCredentials(credentials: CredentialsLike): boolean {
  return Boolean(
    credentials.WOOCOMMERCE_STORE_URL &&
      credentials.WOOCOMMERCE_CONSUMER_KEY &&
      credentials.WOOCOMMERCE_CONSUMER_SECRET
  );
}

/** Acepta "mitienda.com" o la URL completa y devuelve la base sin barra final. */
export function normalizeStoreUrl(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const withScheme = /^https?:\/\//iu.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes(".") || url.hostname.endsWith(".")) {
      return null;
    }
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/u, "")}`;
  } catch {
    return null;
  }
}

/** base64 sin Buffer ni node:crypto (el sandbox de workflows no los tiene). */
export function base64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function authHeader(key: string, secret: string): string {
  return `Basic ${base64(`${key}:${secret}`)}`;
}

export async function wooRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  options: { query?: Record<string, string | number | undefined>; body?: unknown } = {}
): Promise<unknown> {
  const storeUrl = normalizeStoreUrl(credentials.WOOCOMMERCE_STORE_URL);
  if (!storeUrl) {
    throw new Error("La URL de la tienda WooCommerce no es valida");
  }
  const url = new URL(`${storeUrl}/wp-json/wc/v3${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: authHeader(
        credentials.WOOCOMMERCE_CONSUMER_KEY ?? "",
        credentials.WOOCOMMERCE_CONSUMER_SECRET ?? ""
      ),
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        "WooCommerce rechazo la consumer key o el secret. Revisa que sean de la misma tienda y con permiso de lectura y escritura."
      );
    }
    if (response.status === 404) {
      throw new Error(
        "No encontre la ruta. Revisa la URL de la tienda y que la API REST de WooCommerce este activa."
      );
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; code?: string };
      message = data.message ?? data.code ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(stripHtml(message) || `HTTP ${response.status}`);
  }
  return response.json();
}

export function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/gu, "")
    .replace(/&nbsp;/gu, " ")
    .replace(/&amp;/gu, "&")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#0?39;/gu, "'")
    .trim();
}

export type WooOrder = {
  id: number;
  number: string;
  status: string;
  total: number;
  currency: string;
  createdAt: string;
  customerName: string;
  customerEmail: string;
  items: { name: string; quantity: number; total: number }[];
};

export type WooProduct = {
  id: number;
  name: string;
  sku: string;
  price: number;
  stock: number | null;
  status: string;
  permalink: string;
};

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Normaliza un pedido de WooCommerce. Tolera payloads incompletos. */
export function parseOrder(raw: unknown): WooOrder {
  const obj = asObject(raw) ?? {};
  const billing = asObject(obj.billing) ?? {};
  const firstName = typeof billing.first_name === "string" ? billing.first_name : "";
  const lastName = typeof billing.last_name === "string" ? billing.last_name : "";
  const items = Array.isArray(obj.line_items) ? obj.line_items : [];
  return {
    id: asNumber(obj.id),
    number: typeof obj.number === "string" ? obj.number : String(asNumber(obj.id)),
    status: typeof obj.status === "string" ? obj.status : "",
    total: asNumber(obj.total),
    currency: typeof obj.currency === "string" ? obj.currency : "",
    createdAt: typeof obj.date_created === "string" ? obj.date_created : "",
    customerName: `${firstName} ${lastName}`.trim(),
    customerEmail: typeof billing.email === "string" ? billing.email : "",
    items: items.map((item) => {
      const line = asObject(item) ?? {};
      return {
        name: typeof line.name === "string" ? stripHtml(line.name) : "",
        quantity: asNumber(line.quantity),
        total: asNumber(line.total),
      };
    }),
  };
}

/** Normaliza un producto de WooCommerce. Tolera payloads incompletos. */
export function parseProduct(raw: unknown): WooProduct {
  const obj = asObject(raw) ?? {};
  const stockRaw = obj.stock_quantity;
  return {
    id: asNumber(obj.id),
    name: typeof obj.name === "string" ? stripHtml(obj.name) : "",
    sku: typeof obj.sku === "string" ? obj.sku : "",
    price: asNumber(obj.price),
    stock:
      stockRaw === null || stockRaw === undefined ? null : asNumber(stockRaw),
    status: typeof obj.status === "string" ? obj.status : "",
    permalink: typeof obj.permalink === "string" ? obj.permalink : "",
  };
}
