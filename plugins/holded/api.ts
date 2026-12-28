// Holded API v2: https://developers.holded.com
// Auth: Authorization: Bearer <api key>. Los errores vienen en formato
// problem+json de RFC 7807 ({type, title, status, detail}). La v1 vieja
// (/api/invoicing/v1, header "key:") sigue viva pero la nueva es v2.
export const HOLDED_BASE = "https://api.holded.com";

export const NOT_CONFIGURED_ERROR =
  "Holded API key is not configured. Please add it in Project Integrations.";

type CredentialsLike = { HOLDED_API_KEY?: string };

export function hasHoldedCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.HOLDED_API_KEY);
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

export function holdedError(raw: unknown): string {
  const body = asObject(raw);
  if (!body) {
    return "";
  }
  const title = asString(body.title);
  const detail = asString(body.detail);
  if (detail) {
    return title ? `${title}: ${detail}` : detail;
  }
  return title || asString(body.message);
}

function translateHoldedError(status: number, raw: unknown): string {
  const text = holdedError(raw);
  if (status === 401 || status === 403) {
    return "Holded rechazo la API key: revisa la clave y sus permisos (scope sales:invoices.write para facturar)";
  }
  if (status === 404) {
    return "Holded no encontro ese recurso: revisa el id";
  }
  if (status === 422 || status === 400) {
    return text ? `Holded rechazo los datos: ${text}` : "Holded rechazo los datos enviados";
  }
  return text || `HTTP ${status}`;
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

export async function holdedRequest(
  credentials: CredentialsLike,
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; query?: Record<string, string> } = {}
): Promise<unknown> {
  if (!hasHoldedCredentials(credentials)) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }
  const url = new URL(`${HOLDED_BASE}${path}`);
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
      Authorization: `Bearer ${credentials.HOLDED_API_KEY ?? ""}`,
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(60_000),
  });
  const parsed = await readJson(response);
  if (!response.ok) {
    throw new Error(translateHoldedError(response.status, parsed));
  }
  return parsed;
}

/* ------------------------------- Facturas ------------------------------- */

export type HoldedItem = {
  name: string;
  units: number;
  price: number;
  description?: string;
  sku?: string;
};

export function parseItems(
  value: string | undefined
): { items: HoldedItem[] } | { error: string } {
  if (!value || !value.trim()) {
    return { error: "Falta al menos una linea, con name, units y price" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return {
      error: 'Las lineas tienen que ser JSON valido, por ejemplo [{"name":"Buzo","units":1,"price":45.99}]',
    };
  }
  const list = asArray(parsed);
  if (list.length === 0) {
    return { error: "La lista de lineas no puede venir vacia" };
  }
  const items: HoldedItem[] = [];
  for (const raw of list) {
    const entry = asObject(raw);
    if (!entry) {
      return { error: "Cada linea tiene que ser un objeto" };
    }
    const name = asString(entry.name).trim();
    if (!name) {
      return { error: "Cada linea necesita un nombre (name)" };
    }
    const units = asNumber(entry.units);
    if (units <= 0) {
      return { error: `La linea ${name} necesita unidades mayores a 0` };
    }
    const price = asNumber(entry.price);
    if (price < 0) {
      return { error: `La linea ${name} necesita un precio de 0 o mayor` };
    }
    const description = asString(entry.description).trim();
    const sku = asString(entry.sku).trim();
    items.push({
      name,
      units,
      price,
      ...(description ? { description } : {}),
      ...(sku ? { sku } : {}),
    });
  }
  return { items };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function buildInvoice(input: {
  contactId?: string;
  date?: string;
  dueDate?: string;
  description?: string;
  notes?: string;
  currency?: string;
  itemsJson?: string;
}): { body: Json } | { error: string } {
  const contactId = (input.contactId ?? "").trim();
  if (!contactId) {
    return {
      error:
        "Falta el contacto (contact_id): tiene que existir en Holded. Se saca de Listar contactos.",
    };
  }
  const date = (input.date ?? "").trim();
  if (date && !ISO_DATE.test(date)) {
    return { error: "La fecha tiene que venir como yyyy-MM-dd" };
  }
  const dueDate = (input.dueDate ?? "").trim();
  if (dueDate && !ISO_DATE.test(dueDate)) {
    return { error: "El vencimiento tiene que venir como yyyy-MM-dd" };
  }
  const parsedItems = parseItems(input.itemsJson);
  if ("error" in parsedItems) {
    return { error: parsedItems.error };
  }
  const description = (input.description ?? "").trim();
  const notes = (input.notes ?? "").trim();
  const currency = (input.currency ?? "").trim().toUpperCase();
  return {
    body: {
      contact_id: contactId,
      items: parsedItems.items,
      ...(date ? { date } : {}),
      ...(dueDate ? { due_date: dueDate } : {}),
      ...(description ? { description } : {}),
      ...(notes ? { notes } : {}),
      ...(currency ? { currency } : {}),
    },
  };
}

export type HoldedInvoice = {
  id: string;
  number: string;
  contactName: string;
  date: string;
  total: number;
  status: string;
};

export function parseInvoice(raw: unknown): HoldedInvoice {
  const body = asObject(raw) ?? {};
  return {
    id: asString(body.id),
    number: asString(body.number) || String(body.number ?? ""),
    contactName: asString(body.contact_name) || asString(asObject(body.contact)?.name),
    date: asString(body.date),
    total: asNumber(body.total),
    status: asString(body.status),
  };
}

export function parseInvoices(raw: unknown): HoldedInvoice[] {
  const list = Array.isArray(raw) ? raw : asArray(asObject(raw)?.items ?? asObject(raw)?.data);
  return list.map(parseInvoice);
}
