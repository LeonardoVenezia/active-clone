// HubSpot CRM API v3: https://api.hubapi.com/crm/v3/objects
// Auth: token de una app privada (pat-...) con scopes crm.objects.contacts.
export const HUBSPOT_API = "https://api.hubapi.com";

export const NOT_CONFIGURED_ERROR =
  "HubSpot is not configured. Add the private app token in Project Integrations.";

type CredentialsLike = { HUBSPOT_TOKEN?: string };

export function hasHubspotCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.HUBSPOT_TOKEN);
}

export function normalizeEmail(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(value) ? value : null;
}

export async function hubspotRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown
): Promise<unknown> {
  const response = await fetch(`${HUBSPOT_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${credentials.HUBSPOT_TOKEN ?? ""}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("HubSpot rechazo el token de la app privada");
    }
    if (response.status === 403) {
      throw new Error("Al token de HubSpot le falta el scope de contactos");
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; category?: string };
      message = data.message ?? data.category ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    if (/already exists|CONFLICT/iu.test(message)) {
      throw new Error("Ese contacto ya existe en HubSpot. Buscalo o actualizalo.");
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  if (response.status === 204) {
    return {};
  }
  return response.json();
}

export type HubspotContact = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
};

export function parseContact(raw: unknown): HubspotContact {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const props =
    obj.properties && typeof obj.properties === "object"
      ? (obj.properties as Record<string, unknown>)
      : {};
  const text = (key: string) =>
    typeof props[key] === "string" ? (props[key] as string) : "";
  return {
    id: typeof obj.id === "string" ? obj.id : "",
    email: text("email"),
    firstName: text("firstname"),
    lastName: text("lastname"),
    phone: text("phone"),
  };
}

export function parseContacts(raw: unknown): HubspotContact[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return Array.isArray(obj.results) ? obj.results.map(parseContact) : [];
}

/** Cuerpo de contacto: sólo las propiedades que vinieron con valor. */
export function contactBody(input: {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
}): { properties: Record<string, string> } {
  const properties: Record<string, string> = { email: input.email };
  if ((input.firstName ?? "").trim()) {
    properties.firstname = input.firstName as string;
  }
  if ((input.lastName ?? "").trim()) {
    properties.lastname = input.lastName as string;
  }
  if ((input.phone ?? "").trim()) {
    properties.phone = input.phone as string;
  }
  return { properties };
}
