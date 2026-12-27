// Shopify Admin API (GraphQL): https://{tienda}/admin/api/{version}/graphql.json
// Auth: token de una app personalizada del admin (Configuracion, Apps,
// Desarrollar apps, Crear app, Instalar). No requiere OAuth ni revision de
// Shopify: es una clave que se instala y se revoca en la tienda.
export const NOT_CONFIGURED_ERROR =
  "Shopify is not configured. Add the shop domain and the Admin API access token.";

// Shopify mantiene cada version 12 meses. El campo queda editable porque la
// version vence: si responde "unsupported version", se cambia sin tocar codigo.
export const DEFAULT_API_VERSION = "2026-01";

type CredentialsLike = {
  SHOPIFY_SHOP_DOMAIN?: string;
  SHOPIFY_ACCESS_TOKEN?: string;
  SHOPIFY_API_VERSION?: string;
};

export function hasShopifyCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.SHOPIFY_SHOP_DOMAIN && credentials.SHOPIFY_ACCESS_TOKEN);
}

/** Acepta "mitienda", "mitienda.myshopify.com" o la URL completa. */
export function normalizeShopDomain(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) {
    return null;
  }
  const withoutScheme = value.replace(/^https?:\/\//u, "").replace(/\/.*$/u, "");
  const host = withoutScheme.includes(".")
    ? withoutScheme
    : `${withoutScheme}.myshopify.com`;
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/u.test(host)) {
    return null;
  }
  return host;
}

export function apiVersion(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  return /^\d{4}-\d{2}$/u.test(value) ? value : DEFAULT_API_VERSION;
}

export function adminUrl(
  domain: string,
  version: string,
  path = "graphql.json"
): string {
  return `https://${domain}/admin/api/${version}/${path}`;
}

/** Los IDs de GraphQL son GID: gid://shopify/Order/123. */
export function buildGid(resource: string, raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  if (value.startsWith("gid://shopify/")) {
    return value;
  }
  return /^\d+$/u.test(value) ? `gid://shopify/${resource}/${value}` : null;
}

/** Ultimo tramo numerico de un GID, para mostrar y para volver a armar. */
export function numericId(gid: unknown): string {
  if (typeof gid !== "string") {
    return "";
  }
  const parts = gid.split("/");
  return parts.at(-1) ?? "";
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

/** Conexiones de GraphQL: la lista viene en { nodes: [...] }. */
export function nodesOf(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return asArray(asObject(value)?.nodes);
}

export type ShopifyOrder = {
  id: string;
  name: string;
  createdAt: string;
  financialStatus: string;
  fulfillmentStatus: string;
  total: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  items: { title: string; quantity: number }[];
};

export type ShopifyProduct = {
  id: string;
  title: string;
  status: string;
  inventory: number | null;
  variants: { id: string; sku: string; price: number; inventory: number | null }[];
};

export function parseOrderNode(raw: unknown): ShopifyOrder {
  const node = asObject(raw) ?? {};
  const money = asObject(asObject(node.totalPriceSet)?.shopMoney) ?? {};
  const customer = asObject(node.customer) ?? {};
  return {
    id: asString(node.id),
    name: asString(node.name),
    createdAt: asString(node.createdAt),
    financialStatus: asString(node.displayFinancialStatus),
    fulfillmentStatus: asString(node.displayFulfillmentStatus),
    total: asNumber(money.amount),
    currency: asString(money.currencyCode),
    customerName: asString(customer.displayName),
    customerEmail: asString(customer.email),
    items: asArray(asObject(node.lineItems)?.nodes).map((item) => {
      const line = asObject(item) ?? {};
      return { title: asString(line.title), quantity: asNumber(line.quantity) };
    }),
  };
}

export function parseProductNode(raw: unknown): ShopifyProduct {
  const node = asObject(raw) ?? {};
  const inventory = node.totalInventory;
  return {
    id: asString(node.id),
    title: asString(node.title),
    status: asString(node.status),
    inventory:
      inventory === null || inventory === undefined ? null : asNumber(inventory),
    variants: asArray(asObject(node.variants)?.nodes).map((variant) => {
      const item = asObject(variant) ?? {};
      const stock = item.inventoryQuantity;
      return {
        id: asString(item.id),
        sku: asString(item.sku),
        price: asNumber(item.price),
        inventory: stock === null || stock === undefined ? null : asNumber(stock),
      };
    }),
  };
}

/** Errores de GraphQL vienen en el cuerpo con 200: hay que mirarlos igual. */
export function graphqlErrors(payload: unknown): string {
  const errors = asArray(asObject(payload)?.errors);
  if (!errors.length) {
    return "";
  }
  return errors
    .map((error) => asString(asObject(error)?.message))
    .filter(Boolean)
    .join("; ");
}

export async function shopifyGraphql(
  credentials: CredentialsLike,
  query: string,
  variables: Record<string, unknown>
): Promise<Json> {
  const domain = normalizeShopDomain(credentials.SHOPIFY_SHOP_DOMAIN);
  if (!domain) {
    throw new Error("El dominio de la tienda Shopify no es valido");
  }
  const response = await fetch(adminUrl(domain, apiVersion(credentials.SHOPIFY_API_VERSION)), {
    method: "POST",
    headers: {
      "X-Shopify-Access-Token": credentials.SHOPIFY_ACCESS_TOKEN ?? "",
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      "Shopify rechazo el token. Revisa que sea el Admin API access token de la app instalada y que tenga los permisos de lectura que usa el paso."
    );
  }
  if (response.status === 404) {
    throw new Error("No encontre la tienda. Revisa el dominio (.myshopify.com).");
  }
  if (!response.ok) {
    const text = await response.text();
    if (/unsupported|invalid api version/iu.test(text)) {
      throw new Error(
        `Shopify no acepta la version de la API ${apiVersion(credentials.SHOPIFY_API_VERSION)}. Cambiala por la vigente en la conexion.`
      );
    }
    throw new Error(`Shopify respondio HTTP ${response.status}`);
  }

  const payload = (await response.json()) as Json;
  const errors = graphqlErrors(payload);
  if (errors) {
    throw new Error(errors);
  }
  return asObject(payload.data) ?? {};
}
