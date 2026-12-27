// Siigo API (Colombia): https://developers.siigo.com/docs/siigoapi/autenticacion/autenticacion
// Auth: POST /auth with {username, access_key} returns a JWT that lasts 24 hours.
// Every request also carries the Partner-Id header; without it Siigo answers
// header_required. There is no self-service sandbox: test credentials are
// requested from Siigo support with the company NIT.
export const SIIGO_BASE = "https://api.siigo.com";

export const NOT_CONFIGURED_ERROR =
  "Siigo username or access key is not configured. Please add them in Project Integrations.";

export const DEFAULT_PARTNER_ID = "active-clone";

type CredentialsLike = {
  SIIGO_USERNAME?: string;
  SIIGO_ACCESS_KEY?: string;
  SIIGO_PARTNER_ID?: string;
};

export function hasSiigoCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.SIIGO_USERNAME && credentials.SIIGO_ACCESS_KEY);
}

export function partnerId(credentials: CredentialsLike): string {
  const value = (credentials.SIIGO_PARTNER_ID ?? "").trim();
  return value || DEFAULT_PARTNER_ID;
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

/**
 * Siigo uses two shapes: the API answers {Status, Errors:[{Code, Message}]}
 * and /auth answers {status, errors:[{code, message}]}. A 404 comes back as
 * {statusCode, message}.
 */
export function siigoError(raw: unknown): string {
  const body = asObject(raw);
  if (!body) {
    return "";
  }
  const first = asObject(asArray(body.Errors ?? body.errors)[0]) ?? {};
  const code = asString(first.Code ?? first.code);
  const message = asString(first.Message ?? first.message);
  if (message) {
    return translateSiigoError(code, message);
  }
  const loose = asString(body.message);
  if (loose) {
    return loose;
  }
  const status = body.Status ?? body.status ?? body.statusCode;
  return status === undefined ? "" : `Siigo respondio ${String(status)}`;
}

function translateSiigoError(code: string, message: string): string {
  switch (code) {
    case "unauthorized":
      return "Siigo rechazo las credenciales: revisa el usuario y el access key, o si el usuario quedo bloqueado";
    case "header_required":
      return "Falta el header Partner-Id, que Siigo pide en todas las llamadas";
    case "blocked_transactions":
      return "Siigo tiene la empresa bloqueada para crear comprobantes";
    case "already_exists":
      return `Ya existe un registro con esos datos (${message})`;
    case "parameter_required":
      return `Falta un dato obligatorio: ${message}`;
    case "invalid_value":
      return `Siigo rechazo un valor: ${message}`;
    case "document_settings":
      return "La configuracion del tipo de comprobante no permite esta operacion";
    case "invalid_dian_resolution":
      return "La resolucion de la DIAN no es valida para este comprobante";
    default:
      return code ? `${message} (${code})` : message;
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

export async function siigoAuth(credentials: CredentialsLike): Promise<string> {
  if (!hasSiigoCredentials(credentials)) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }
  const response = await fetch(`${SIIGO_BASE}/auth`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "Partner-Id": partnerId(credentials),
    },
    body: JSON.stringify({
      username: credentials.SIIGO_USERNAME,
      access_key: credentials.SIIGO_ACCESS_KEY,
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const parsed = await readJson(response);
  if (!response.ok) {
    throw new Error(siigoError(parsed) || `HTTP ${response.status}`);
  }
  const token = asString(asObject(parsed)?.access_token);
  if (!token) {
    throw new Error("Siigo no devolvio un access_token");
  }
  return token;
}

export async function siigoRequest(
  credentials: CredentialsLike,
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; query?: Record<string, string> } = {}
): Promise<unknown> {
  const token = await siigoAuth(credentials);
  const url = new URL(`${SIIGO_BASE}${path}`);
  for (const [key, value] of Object.entries(init.query ?? {})) {
    if (value) {
      url.searchParams.set(key, value);
    }
  }
  const method = init.method ?? "GET";
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "Partner-Id": partnerId(credentials),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    // La doc pide 120 s o mas: crear una factura puede tardar en picos.
    signal: AbortSignal.timeout(120_000),
  });
  const parsed = await readJson(response);
  if (!response.ok) {
    throw new Error(siigoError(parsed) || `HTTP ${response.status}`);
  }
  return parsed;
}

/* ------------------------------ Facturas ------------------------------ */

export type SiigoInvoiceItem = {
  code: string;
  quantity: number;
  price: number;
  description?: string;
};

export type InvoiceInput = {
  documentId?: string;
  date?: string;
  customerIdentification?: string;
  sellerId?: string;
  itemsJson?: string;
  observations?: string;
  stampSend?: string;
  mailSend?: string;
};

/** Hoy en Colombia, que es la fecha que Siigo usa para los comprobantes. */
export function todayInColombia(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

export function parseItems(
  value: string | undefined
): { items: SiigoInvoiceItem[] } | { error: string } {
  if (!value || !value.trim()) {
    return { error: "Falta al menos un item, con code, quantity y price" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return { error: "Los items tienen que ser JSON valido, por ejemplo [{\"code\":\"001\",\"quantity\":1,\"price\":1000}]" };
  }
  const list = asArray(parsed);
  if (list.length === 0) {
    return { error: "La lista de items no puede venir vacia" };
  }
  const items: SiigoInvoiceItem[] = [];
  for (const raw of list) {
    const entry = asObject(raw);
    if (!entry) {
      return { error: "Cada item tiene que ser un objeto" };
    }
    const code = asString(entry.code).trim();
    if (!code) {
      return { error: "Cada item necesita el codigo del producto (code)" };
    }
    const quantity = asNumber(entry.quantity);
    if (quantity <= 0) {
      return { error: `El item ${code} necesita una cantidad mayor a 0` };
    }
    const price = asNumber(entry.price);
    if (price < 0) {
      return { error: `El item ${code} necesita un precio de 0 o mayor` };
    }
    const description = asString(entry.description).trim();
    items.push({
      code,
      quantity,
      price,
      ...(description ? { description } : {}),
    });
  }
  return { items };
}

function isTrue(value: string | undefined): boolean {
  return ["true", "1", "si", "sí", "yes"].includes((value ?? "").trim().toLowerCase());
}

export function buildInvoice(
  input: InvoiceInput
): { body: Json } | { error: string } {
  const documentId = asNumber(input.documentId);
  if (documentId <= 0) {
    return { error: "Falta el tipo de comprobante (documentId), por ejemplo 24 para factura de venta" };
  }
  const sellerId = asNumber(input.sellerId);
  if (sellerId <= 0) {
    return { error: "Falta el vendedor (sellerId); se consulta en /v1/users" };
  }
  const customerIdentification = (input.customerIdentification ?? "").trim();
  if (!customerIdentification) {
    return { error: "Falta la identificacion del cliente, que tiene que existir en Siigo" };
  }
  const date = (input.date ?? "").trim() || todayInColombia();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { error: "La fecha tiene que venir como yyyy-MM-dd" };
  }
  const parsedItems = parseItems(input.itemsJson);
  if ("error" in parsedItems) {
    return { error: parsedItems.error };
  }
  const observations = (input.observations ?? "").trim();
  return {
    body: {
      document: { id: documentId },
      date,
      customer: { identification: customerIdentification, branch_office: 0 },
      seller: sellerId,
      items: parsedItems.items,
      ...(observations ? { observations } : {}),
      ...(isTrue(input.stampSend) ? { stamp: { send: true } } : {}),
      ...(isTrue(input.mailSend) ? { mail: { send: true } } : {}),
    },
  };
}

export type SiigoInvoice = {
  id: string;
  name: string;
  number: string;
  date: string;
  total: number;
  status: string;
};

export function parseInvoice(raw: unknown): SiigoInvoice {
  const body = asObject(raw) ?? {};
  return {
    id: asString(body.id) || String(body.id ?? ""),
    name: asString(body.name),
    number: asString(body.number) || String(body.number ?? ""),
    date: asString(body.date),
    total: asNumber(body.total),
    status: asString(body.status),
  };
}

/* --------------------------- Clientes y productos --------------------------- */

export type SiigoCustomer = {
  id: string;
  identification: string;
  name: string;
  active: boolean;
};

/** En Siigo el nombre del tercero viene como lista de partes. */
function joinName(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((part) => asString(part)).filter(Boolean).join(" ");
  }
  return asString(value);
}

function asList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) {
    return raw;
  }
  const results = asObject(raw)?.results;
  return asArray(results);
}

export function parseCustomers(raw: unknown): SiigoCustomer[] {
  return asList(raw).map((item) => {
    const entry = asObject(item) ?? {};
    return {
      id: asString(entry.id) || String(entry.id ?? ""),
      identification: asString(entry.identification) || String(entry.identification ?? ""),
      name: joinName(entry.name),
      active: entry.active === true || entry.active === "true",
    };
  });
}

export type SiigoProduct = {
  id: string;
  code: string;
  name: string;
  price: number;
  stock: number;
  active: boolean;
};

/** El precio viene como lista de {currency_code, price}. */
function firstPrice(value: unknown): number {
  if (Array.isArray(value)) {
    return asNumber(asObject(value[0])?.price);
  }
  return asNumber(value);
}

export function parseProducts(raw: unknown): SiigoProduct[] {
  return asList(raw).map((item) => {
    const entry = asObject(item) ?? {};
    return {
      id: asString(entry.id) || String(entry.id ?? ""),
      code: asString(entry.code),
      name: joinName(entry.name),
      price: firstPrice(entry.price),
      stock: asNumber(entry.stock ?? asObject(entry.available_quantity)?.quantity),
      active: entry.active === true || entry.active === "true",
    };
  });
}
