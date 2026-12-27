// Facturama API (CFDI 4.0, México): https://facturama.mx/docs/es/api-reference/introduction
// Auth: HTTP Basic with the portal user and password (no separate API key).
// Sandbox and production share payloads and headers; only the host changes.
export const FACTURAMA_HOSTS = {
  sandbox: "https://apisandbox.facturama.mx",
  production: "https://api.facturama.mx",
} as const;

export type FacturamaEnvironment = keyof typeof FACTURAMA_HOSTS;

export const NOT_CONFIGURED_ERROR =
  "Facturama user or password is not configured. Please add them in Project Integrations.";

type Credentials = {
  FACTURAMA_USER?: string;
  FACTURAMA_PASSWORD?: string;
  FACTURAMA_ENVIRONMENT?: string;
};

export function hasFacturamaCredentials(credentials: Credentials): boolean {
  return Boolean(credentials.FACTURAMA_USER && credentials.FACTURAMA_PASSWORD);
}

/** Sandbox unless the connection explicitly says production. */
export function facturamaEnvironment(credentials: Credentials): FacturamaEnvironment {
  const value = (credentials.FACTURAMA_ENVIRONMENT ?? "").trim().toLowerCase();
  return value === "production" || value === "produccion" || value === "producción"
    ? "production"
    : "sandbox";
}

export function facturamaBaseUrl(credentials: Credentials): string {
  return FACTURAMA_HOSTS[facturamaEnvironment(credentials)];
}

function authHeader(credentials: Credentials): string {
  const user = credentials.FACTURAMA_USER ?? "";
  const password = credentials.FACTURAMA_PASSWORD ?? "";
  return `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
}

type FacturamaErrorBody = {
  Message?: string;
  message?: string;
  error?: string;
  ModelState?: Record<string, string[]>;
};

/** Facturama answers { Message, ModelState } on validation errors and plain text on others. */
function errorMessage(status: number, body: FacturamaErrorBody | string): string {
  if (typeof body === "string") {
    const text = body.trim();
    return text.length > 0 ? `HTTP ${status}: ${text.slice(0, 300)}` : `HTTP ${status}`;
  }
  const detail = body.ModelState
    ? Object.entries(body.ModelState)
        .map(([field, messages]) => `${field}: ${(messages ?? []).join(", ")}`)
        .join(" | ")
    : "";
  const message = body.Message ?? body.message ?? body.error ?? "";
  if (message && detail) return `${message} (${detail})`;
  if (message) return message;
  if (detail) return detail;
  return `HTTP ${status}`;
}

export async function facturamaRequest(
  credentials: Credentials,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<unknown> {
  const url = `${facturamaBaseUrl(credentials)}${path}`;
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: authHeader(credentials),
      Accept: "application/json",
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

  const raw = await response.text();
  let parsed: unknown = raw;
  try {
    parsed = raw.length > 0 ? JSON.parse(raw) : null;
  } catch {
    // Some endpoints answer with plain text.
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Facturama rechazó las credenciales (HTTP 401). Revisá usuario y contraseña.");
    }
    throw new Error(errorMessage(response.status, parsed as FacturamaErrorBody | string));
  }
  return parsed;
}

/** Downloads a PDF/XML from Facturama as base64, plus the text itself when it is XML. */
export async function facturamaDownload(
  credentials: Credentials,
  path: string
): Promise<{ contentType: string; base64: string; bytes: number; text?: string }> {
  const url = `${facturamaBaseUrl(credentials)}${path}`;
  const response = await fetch(url, { headers: { Authorization: authHeader(credentials) } });
  if (!response.ok) {
    const raw = await response.text();
    let parsed: FacturamaErrorBody | string = raw;
    try {
      parsed = JSON.parse(raw) as FacturamaErrorBody;
    } catch {
      // keep text
    }
    throw new Error(errorMessage(response.status, parsed));
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const contentType = response.headers.get("content-type") ?? "application/octet-stream";
  const isXml = contentType.includes("xml");
  return {
    contentType,
    base64: buffer.toString("base64"),
    bytes: buffer.byteLength,
    ...(isXml ? { text: buffer.toString("utf8") } : {}),
  };
}
