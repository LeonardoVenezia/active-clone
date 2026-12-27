// SendGrid v3 Mail Send API: https://api.sendgrid.com/v3
// Auth: Bearer con una API key con permiso Mail Send.
export const SENDGRID_API = "https://api.sendgrid.com/v3";

export const NOT_CONFIGURED_ERROR =
  "SendGrid is not configured. Add the API key in Project Integrations.";

type CredentialsLike = { SENDGRID_API_KEY?: string };

export function hasSendgridCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.SENDGRID_API_KEY);
}

export type Recipient = { email: string; name?: string };

export function parseRecipients(raw: string | undefined): Recipient[] {
  return (raw ?? "")
    .split(/[,;\n]/u)
    .map((item) => item.trim())
    .filter((item) => item.includes("@"))
    .map((item) => {
      const match = item.match(/^(.*)<([^>]+)>$/u);
      if (match) {
        const name = match[1].trim().replace(/^"|"$/gu, "");
        return name
          ? { email: match[2].trim(), name }
          : { email: match[2].trim() };
      }
      return { email: item };
    });
}

export function normalizeEmail(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(value) ? value : null;
}

/** Cuerpo de /mail/send: texto plano o plantilla dinamica, nunca los dos. */
export function mailBody(options: {
  to: Recipient[];
  from: { email: string; name?: string };
  subject?: string;
  text?: string;
  templateId?: string;
  templateData?: Record<string, unknown> | null;
}) {
  const personalization: Record<string, unknown> = { to: options.to };
  if (options.templateData) {
    personalization.dynamic_template_data = options.templateData;
  }
  return {
    personalizations: [personalization],
    from: options.from,
    ...(options.templateId
      ? { template_id: options.templateId }
      : {
          subject: options.subject ?? "",
          content: [{ type: "text/plain", value: options.text ?? "" }],
        }),
  };
}

export async function sendgridRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST",
  path: string,
  body?: unknown
): Promise<unknown> {
  const response = await fetch(`${SENDGRID_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${credentials.SENDGRID_API_KEY ?? ""}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("SendGrid rechazo la API key");
    }
    let message = "";
    try {
      const data = (await response.json()) as {
        errors?: Array<{ message?: string }>;
      };
      message = Array.isArray(data.errors) ? (data.errors[0]?.message ?? "") : "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}

export type SendgridTemplate = { id: string; name: string; updatedAt: string };

export function parseTemplates(raw: unknown): SendgridTemplate[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(obj.result) ? obj.result : [];
  return list.map((item) => {
    const entry = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    return {
      id: typeof entry.id === "string" ? entry.id : "",
      name: typeof entry.name === "string" ? entry.name : "",
      updatedAt: typeof entry.updated_at === "string" ? entry.updated_at : "",
    };
  });
}
