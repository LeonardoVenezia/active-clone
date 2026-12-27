// Klaviyo API: https://developers.klaviyo.com
// Auth: private API key (pk_...) en el header Klaviyo-API-Key. Klaviyo versiona
// por fecha: el header revision es obligatorio y va fijo hasta que migremos.
export const KLAVIYO_API = "https://a.klaviyo.com/api";
export const DEFAULT_REVISION = "2024-10-15";

export const NOT_CONFIGURED_ERROR =
  "Klaviyo is not configured. Add the private API key in Project Integrations.";

type CredentialsLike = {
  KLAVIYO_API_KEY?: string;
  KLAVIYO_REVISION?: string;
};

export function hasKlaviyoCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.KLAVIYO_API_KEY);
}

export function revision(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/u.test(value) ? value : DEFAULT_REVISION;
}

export function normalizeEmail(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(value) ? value : null;
}

export async function klaviyoRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown
): Promise<unknown> {
  const response = await fetch(`${KLAVIYO_API}${path}`, {
    method,
    headers: {
      Authorization: `Klaviyo-API-Key ${credentials.KLAVIYO_API_KEY ?? ""}`,
      revision: revision(credentials.KLAVIYO_REVISION),
      accept: "application/vnd.api+json",
      ...(body ? { "content-type": "application/vnd.api+json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Klaviyo rechazo la API key o le falta el scope");
    }
    let message = "";
    try {
      const data = (await response.json()) as {
        errors?: Array<{ detail?: string; title?: string }>;
      };
      const first = Array.isArray(data.errors) ? data.errors[0] : undefined;
      message = first?.detail ?? first?.title ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  if (response.status === 204) {
    return {};
  }
  return response.json();
}

export type KlaviyoProfile = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
};

export function parseProfile(raw: unknown): KlaviyoProfile {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const data =
    obj.data && typeof obj.data === "object"
      ? (obj.data as Record<string, unknown>)
      : obj;
  const attributes =
    data.attributes && typeof data.attributes === "object"
      ? (data.attributes as Record<string, unknown>)
      : {};
  return {
    id: typeof data.id === "string" ? data.id : "",
    email: typeof attributes.email === "string" ? attributes.email : "",
    firstName: typeof attributes.first_name === "string" ? attributes.first_name : "",
    lastName: typeof attributes.last_name === "string" ? attributes.last_name : "",
    phone: typeof attributes.phone_number === "string" ? attributes.phone_number : "",
  };
}

/** Cuerpo JSON:API para crear o actualizar un perfil. */
export function profileBody(
  email: string,
  firstName: string | undefined,
  lastName: string | undefined,
  properties: Record<string, unknown> | null
) {
  return {
    data: {
      type: "profile",
      attributes: {
        email,
        ...((firstName ?? "").trim() ? { first_name: firstName } : {}),
        ...((lastName ?? "").trim() ? { last_name: lastName } : {}),
        ...(properties ? { properties } : {}),
      },
    },
  };
}

/** Cuerpo JSON:API de un evento, que es lo que dispara los flujos de Klaviyo. */
export function eventBody(
  metric: string,
  email: string,
  properties: Record<string, unknown> | null
) {
  return {
    data: {
      type: "event",
      attributes: {
        properties: properties ?? {},
        metric: { data: { type: "metric", attributes: { name: metric } } },
        profile: { data: { type: "profile", attributes: { email } } },
      },
    },
  };
}
