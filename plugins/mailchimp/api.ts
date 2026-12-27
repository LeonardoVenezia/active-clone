// Mailchimp Marketing API v3: https://{dc}.api.mailchimp.com/3.0
// Auth: API key con el datacenter como sufijo (xxxx-us10). Se usa Basic con
// cualquier usuario y la key como contrasena, y el host depende del sufijo.
export const NOT_CONFIGURED_ERROR =
  "Mailchimp is not configured. Add the API key in Project Integrations.";

type CredentialsLike = { MAILCHIMP_API_KEY?: string };

export function hasMailchimpCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.MAILCHIMP_API_KEY);
}

/** El sufijo despues del guion es el datacenter (us10, us21, ...). */
export function dataCenter(key: string | undefined): string | null {
  const value = (key ?? "").trim();
  const match = value.match(/-([a-z]{2}\d{1,3})$/u);
  return match ? match[1] : null;
}

export function apiBase(key: string | undefined): string | null {
  const dc = dataCenter(key);
  return dc ? `https://${dc}.api.mailchimp.com/3.0` : null;
}

export function base64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export const MEMBER_STATUSES = [
  "subscribed",
  "unsubscribed",
  "cleaned",
  "pending",
  "transactional",
] as const;

export function normalizeEmail(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(value) ? value : null;
}

export async function mailchimpRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT" | "PATCH",
  path: string,
  options: { query?: Record<string, string | number | undefined>; body?: unknown } = {}
): Promise<unknown> {
  const key = (credentials.MAILCHIMP_API_KEY ?? "").trim();
  const base = apiBase(key);
  if (!base) {
    throw new Error(
      "La API key de Mailchimp tiene que terminar en el datacenter, por ejemplo -us10"
    );
  }
  const url = new URL(`${base}${path}`);
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(name, String(value));
    }
  }
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Basic ${base64(`active-clone:${key}`)}`,
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Mailchimp rechazo la API key");
    }
    let message = "";
    try {
      const data = (await response.json()) as { detail?: string; title?: string };
      message = data.detail ?? data.title ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    if (/member exists/iu.test(message)) {
      throw new Error(
        "Ese contacto ya existe en la lista. Cambia el estado desde Mailchimp o usa otra lista."
      );
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

export type MailchimpMember = {
  id: string;
  email: string;
  status: string;
  tagsCount: number;
  lastName: string;
  firstName: string;
};

export function parseMember(raw: unknown): MailchimpMember {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    id: typeof obj.id === "string" ? obj.id : "",
    email:
      typeof obj.email_address === "string"
        ? obj.email_address
        : typeof obj.email === "string"
          ? obj.email
          : "",
    status: typeof obj.status === "string" ? obj.status : "",
    tagsCount: Array.isArray(obj.tags) ? obj.tags.length : 0,
    firstName: typeof obj.merge_fields === "object" && obj.merge_fields
      ? String((obj.merge_fields as Record<string, unknown>).FNAME ?? "")
      : "",
    lastName: typeof obj.merge_fields === "object" && obj.merge_fields
      ? String((obj.merge_fields as Record<string, unknown>).LNAME ?? "")
      : "",
  };
}

export function parseMembers(raw: unknown): MailchimpMember[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return Array.isArray(obj.members) ? obj.members.map(parseMember) : [];
}
