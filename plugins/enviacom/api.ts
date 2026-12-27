// Envia.com Shipping API: https://docs.envia.com
// Auth: token de la cuenta en el header Authorization: Bearer.
// Ojo: casi todos los errores vuelven con HTTP 200 y meta: "error" en el cuerpo.
// El unico 4xx es el 401, que devuelve texto plano, no JSON.
export const ENVIA_PROD = "https://api.envia.com";
export const ENVIA_TEST = "https://api-test.envia.com";

export const NOT_CONFIGURED_ERROR =
  "Envia.com is not configured. Add the account token in Project Integrations.";

type CredentialsLike = { ENVIA_TOKEN?: string; ENVIA_ENV?: string };

export function hasEnviacomCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.ENVIA_TOKEN);
}

/** La cuenta de prueba usa otro host y sus guias no sirven para enviar. */
export function baseUrl(env: string | undefined): string {
  return (env ?? "").trim().toLowerCase() === "test" ? ENVIA_TEST : ENVIA_PROD;
}

export type EnviaAddress = {
  name: string;
  phone: string;
  street: string;
  number: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  district?: string;
  email?: string;
  company?: string;
};

export type AddressInput = {
  name?: string;
  phone?: string;
  street?: string;
  number?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  district?: string;
  email?: string;
  company?: string;
};

/** Arma una direccion de Envia desde los campos del formulario. */
export function buildAddress(input: AddressInput): EnviaAddress {
  const text = (value: string | undefined) => (value ?? "").trim();
  return {
    name: text(input.name),
    phone: text(input.phone),
    street: text(input.street),
    number: text(input.number),
    city: text(input.city),
    state: text(input.state).toUpperCase(),
    country: text(input.country).toUpperCase(),
    postalCode: text(input.postalCode),
    ...(text(input.district) ? { district: text(input.district) } : {}),
    ...(text(input.email) ? { email: text(input.email) } : {}),
    ...(text(input.company) ? { company: text(input.company) } : {}),
  };
}

/** Devuelve el motivo por el que una direccion no sirve, o null si esta bien. */
export function validateAddress(address: EnviaAddress): string | null {
  if (!address.name) {
    return "Falta el nombre";
  }
  if (!address.phone) {
    return "Falta el telefono";
  }
  if (!address.street) {
    return "Falta la calle";
  }
  if (!address.city) {
    return "Falta la ciudad";
  }
  if (!/^[A-Z]{2}$/u.test(address.country)) {
    return "El pais va en dos letras (MX, AR, CO)";
  }
  if (!address.postalCode) {
    return "Falta el codigo postal";
  }
  return null;
}

export type PackageInput = {
  content?: string;
  amount?: string;
  declaredValue?: string;
  weight?: string;
  length?: string;
  width?: string;
  height?: string;
};

export type EnviaPackage = {
  type: string;
  content: string;
  amount: number;
  declaredValue: number;
  weight: number;
  weightUnit: string;
  lengthUnit: string;
  dimensions: { length: number; width: number; height: number };
};

/** Un solo paquete con las medidas en cm y el peso en kg. */
export function buildPackage(input: PackageInput): EnviaPackage | null {
  const weight = Number(input.weight);
  const length = Number(input.length);
  const width = Number(input.width);
  const height = Number(input.height);
  if (!Number.isFinite(weight) || weight < 0.01) {
    return null;
  }
  if (
    !Number.isFinite(length) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    length <= 0 ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  const amount = Number(input.amount);
  const declaredValue = Number(input.declaredValue);
  return {
    type: "box",
    content: (input.content ?? "").trim() || "general",
    amount: Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 1,
    declaredValue: Number.isFinite(declaredValue) && declaredValue >= 0 ? declaredValue : 0,
    weight,
    weightUnit: "KG",
    lengthUnit: "CM",
    dimensions: { length, width, height },
  };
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

/** El error de Envia vive en el cuerpo, no en el status HTTP. */
export function enviaError(raw: unknown): string {
  const payload = asObject(raw);
  if (!payload) {
    return "";
  }
  if (asString(payload.meta) !== "error") {
    return "";
  }
  const error = asObject(payload.error) ?? {};
  const description = asString(error.description);
  const message = asString(error.message);
  const code = error.code;
  const detail = message || description;
  if (detail) {
    return typeof code === "number" ? `${detail} (codigo ${code})` : detail;
  }
  return "Envia respondio con un error sin detalle";
}

export type EnviaRate = {
  carrier: string;
  service: string;
  serviceDescription: string;
  deliveryEstimate: string;
  totalPrice: number;
  currency: string;
};

export function parseRates(raw: unknown): EnviaRate[] {
  return asArray(asObject(raw)?.data).map((item) => {
    const rate = asObject(item) ?? {};
    return {
      carrier: asString(rate.carrier),
      service: asString(rate.service),
      serviceDescription: asString(rate.serviceDescription),
      deliveryEstimate: asString(rate.deliveryEstimate),
      totalPrice: asNumber(rate.totalPrice),
      currency: asString(rate.currency),
    };
  });
}

export type EnviaLabel = {
  carrier: string;
  service: string;
  shipmentId: number;
  trackingNumber: string;
  trackUrl: string;
  label: string;
  totalPrice: number;
  currency: string;
};

export function parseLabels(raw: unknown): EnviaLabel[] {
  return asArray(asObject(raw)?.data).map((item) => {
    const label = asObject(item) ?? {};
    return {
      carrier: asString(label.carrier),
      service: asString(label.service),
      shipmentId: asNumber(label.shipmentId),
      trackingNumber: asString(label.trackingNumber),
      trackUrl: asString(label.trackUrl),
      label: asString(label.label),
      totalPrice: asNumber(label.totalPrice),
      currency: asString(label.currency),
    };
  });
}

export type EnviaEvent = { event: string; description: string; location: string; date: string };

export type EnviaTracking = {
  trackingNumber: string;
  carrier: string;
  status: string;
  estimatedDelivery: string;
  shippedAt: string;
  deliveredAt: string;
  trackUrl: string;
  events: EnviaEvent[];
};

export function parseTracking(raw: unknown): EnviaTracking[] {
  return asArray(asObject(raw)?.data).map((item) => {
    const shipment = asObject(item) ?? {};
    return {
      trackingNumber: asString(shipment.trackingNumber),
      carrier: asString(shipment.carrier),
      status: asString(shipment.status),
      estimatedDelivery: asString(shipment.estimatedDelivery),
      shippedAt: asString(shipment.shippedAt),
      deliveredAt: asString(shipment.deliveredAt),
      trackUrl: asString(shipment.trackUrl),
      events: asArray(shipment.eventHistory).map((event) => {
        const entry = asObject(event) ?? {};
        return {
          event: asString(entry.event),
          description: asString(entry.description),
          location: asString(entry.location),
          date: asString(entry.date),
        };
      }),
    };
  });
}

export async function enviaRequest(
  credentials: CredentialsLike,
  path: string,
  body: unknown
): Promise<unknown> {
  const response = await fetch(`${baseUrl(credentials.ENVIA_ENV)}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${(credentials.ENVIA_TOKEN ?? "").trim()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
  if (response.status === 401) {
    throw new Error(
      "Envia rechazo el token. Revisa que sea el de la cuenta y que coincida con el entorno (produccion o prueba)."
    );
  }
  if (response.status === 402) {
    throw new Error("La cuenta de Envia no tiene saldo para comprar la guia");
  }
  if (response.status === 429) {
    throw new Error("Envia limito los pedidos por minuto. Espera y reintenta");
  }
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    // Respuesta que no era JSON (por ejemplo "Authentication error.").
    throw new Error(text.slice(0, 200) || `Envia respondio HTTP ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(`Envia respondio HTTP ${response.status}`);
  }
  const error = enviaError(payload);
  if (error) {
    throw new Error(error);
  }
  return payload;
}
