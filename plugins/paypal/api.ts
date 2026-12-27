// PayPal REST API.
// Auth: client credentials, not user authorization. POST /v1/oauth2/token with
// Basic client_id:client_secret returns an access token that lasts hours, so
// there is no third-party OAuth lane involved. Sandbox and live are separate
// hosts and separate credentials.
import { toBase64 } from "@/lib/steps/signatures";

export const PAYPAL_HOSTS = {
  sandbox: "https://api-m.sandbox.paypal.com",
  live: "https://api-m.paypal.com",
} as const;

export type PaypalEnv = keyof typeof PAYPAL_HOSTS;

export const NOT_CONFIGURED_ERROR =
  "PayPal client id or secret is not configured. Please add them in Project Integrations.";

type CredentialsLike = {
  PAYPAL_CLIENT_ID?: string;
  PAYPAL_CLIENT_SECRET?: string;
  PAYPAL_ENV?: string;
};

export function hasPaypalCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.PAYPAL_CLIENT_ID && credentials.PAYPAL_CLIENT_SECRET);
}

export function resolveEnv(value: string | undefined): PaypalEnv {
  return (value ?? "").trim().toLowerCase() === "live" ? "live" : "sandbox";
}

export function baseHost(credentials: CredentialsLike): string {
  return PAYPAL_HOSTS[resolveEnv(credentials.PAYPAL_ENV)];
}

/** Basic auth: base64 de client_id:client_secret, sin Buffer. */
export function basicAuth(credentials: CredentialsLike): string {
  const raw = `${credentials.PAYPAL_CLIENT_ID ?? ""}:${credentials.PAYPAL_CLIENT_SECRET ?? ""}`;
  return `Basic ${toBase64(new TextEncoder().encode(raw))}`;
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

export function paypalError(raw: unknown): string {
  const body = asObject(raw);
  if (!body) {
    return "";
  }
  const error = asString(body.error);
  const description = asString(body.error_description);
  if (error || description) {
    return description ? `${description} (${error})` : error;
  }
  const first = asObject(asArray(body.details)[0]);
  const issue = asString(first?.issue);
  const description2 = asString(first?.description);
  if (description2) {
    return issue ? `${description2} (${issue})` : description2;
  }
  return asString(body.message);
}

function translatePaypalError(code: string): string {
  switch (code) {
    case "invalid_client":
      return "PayPal rechazo las credenciales: revisa client id y secret, y que sean del mismo entorno (sandbox o live)";
    case "INVALID_REQUEST":
      return "PayPal rechazo el pedido: revisa monto, moneda y purchase_units";
    case "ORDER_NOT_APPROVED":
      return "El comprador todavia no aprobo la orden, no se puede capturar";
    case "ORDER_ALREADY_CAPTURED":
      return "Esa orden ya fue capturada";
    case "RESOURCE_NOT_FOUND":
      return "PayPal no encontro ese id: puede ser de otro entorno";
    default:
      return "";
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

export async function paypalToken(credentials: CredentialsLike): Promise<string> {
  if (!hasPaypalCredentials(credentials)) {
    throw new Error(NOT_CONFIGURED_ERROR);
  }
  const key = `${resolveEnv(credentials.PAYPAL_ENV)}:${credentials.PAYPAL_CLIENT_ID}`;
  if (cachedToken && cachedToken.key === key && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }
  const response = await fetch(`${baseHost(credentials)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Accept-Language": "en_US",
      Authorization: basicAuth(credentials),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(60_000),
  });
  const parsed = await readJson(response);
  const body = asObject(parsed) ?? {};
  if (!response.ok) {
    const code = asString(body.error);
    const translated = translatePaypalError(code);
    throw new Error(translated || paypalError(parsed) || `HTTP ${response.status}`);
  }
  const token = asString(body.access_token);
  if (!token) {
    throw new Error("PayPal no devolvio access_token");
  }
  const expiresIn = asNumber(body.expires_in) || 300;
  cachedToken = { key, token, expiresAt: Date.now() + (expiresIn - 60) * 1000 };
  return token;
}

export async function paypalRequest(
  credentials: CredentialsLike,
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown } = {}
): Promise<unknown> {
  const token = await paypalToken(credentials);
  const method = init.method ?? "GET";
  const response = await fetch(`${baseHost(credentials)}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(60_000),
  });
  const parsed = await readJson(response);
  if (!response.ok) {
    const code = asString(asObject(parsed)?.name) || asString(asObject(parsed)?.error);
    const translated = translatePaypalError(code);
    throw new Error(translated || paypalError(parsed) || `HTTP ${response.status}`);
  }
  return parsed;
}

/* -------------------------------- Ordenes -------------------------------- */

const CURRENCY = /^[A-Z]{3}$/;

export function buildOrder(input: {
  amount?: string;
  currency?: string;
  description?: string;
  reference?: string;
}): { body: Json } | { error: string } {
  const value = (input.amount ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
    return { error: "El monto tiene que ser un numero mayor a 0, con hasta dos decimales" };
  }
  const currency = (input.currency ?? "").trim().toUpperCase();
  if (!CURRENCY.test(currency)) {
    return { error: "La moneda tiene que ser un codigo de tres letras, por ejemplo USD o ARS" };
  }
  const description = (input.description ?? "").trim();
  const reference = (input.reference ?? "").trim();
  return {
    body: {
      intent: "CAPTURE",
      purchase_units: [
        {
          amount: { currency_code: currency, value },
          ...(description ? { description } : {}),
          ...(reference ? { custom_id: reference } : {}),
        },
      ],
    },
  };
}

export type PaypalOrder = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  approveUrl: string;
  captureId: string;
};

function mapOrder(raw: unknown): PaypalOrder {
  const body = asObject(raw) ?? {};
  const unit = asObject(asArray(body.purchase_units)[0]) ?? {};
  const amount = asObject(unit.amount) ?? {};
  const payments = asObject(body.payments);
  const capture = asObject(asArray(payments?.captures)[0]) ?? {};
  const links = asArray(body.links);
  const approve = links.find(
    (link) => asString(asObject(link)?.rel) === "approve" || asString(asObject(link)?.rel) === "payer-action"
  );
  return {
    id: asString(body.id),
    status: asString(body.status),
    amount: asNumber(amount.value) || asNumber(asObject(capture.amount)?.value),
    currency: asString(amount.currency_code) || asString(asObject(capture.amount)?.currency_code),
    approveUrl: asString(asObject(approve)?.href),
    captureId: asString(capture.id),
  };
}

export function parseOrder(raw: unknown): PaypalOrder {
  return mapOrder(raw);
}

export type PaypalRefund = {
  id: string;
  status: string;
  amount: number;
  currency: string;
};

export function parseRefund(raw: unknown): PaypalRefund {
  const body = asObject(raw) ?? {};
  const amount = asObject(body.amount) ?? {};
  return {
    id: asString(body.id),
    status: asString(body.status),
    amount: asNumber(amount.value),
    currency: asString(amount.currency_code),
  };
}
