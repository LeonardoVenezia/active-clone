// Brevo API v3: https://developers.brevo.com
// Auth: API key v3 (xkeysib-...) en el header api-key. Se crea y se revoca en
// Brevo, Configuracion, Claves API.
export const BREVO_API = "https://api.brevo.com/v3";

export const NOT_CONFIGURED_ERROR =
  "Brevo is not configured. Add the API key in Project Integrations.";

type CredentialsLike = { BREVO_API_KEY?: string };

export function hasBrevoCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.BREVO_API_KEY);
}

export async function brevoRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown
): Promise<unknown> {
  const response = await fetch(`${BREVO_API}${path}`, {
    method,
    headers: {
      "api-key": credentials.BREVO_API_KEY ?? "",
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Brevo rechazo la API key");
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; code?: string };
      message = data.message ?? data.code ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}

/** Separa "Ana <ana@x.com>, luis@y.com" en la lista que espera Brevo. */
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

/** Normaliza el email de un contacto y valida lo minimo. */
export function normalizeEmail(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(value)) {
    return null;
  }
  return value;
}

/** Brevo devuelve las listas como enteros: acepta "3, 7" o [3,7]. */
export function parseListIds(raw: string | undefined): number[] {
  return (raw ?? "")
    .split(/[,;\s]+/u)
    .map((item) => Number(item))
    .filter((value) => Number.isInteger(value) && value > 0);
}
