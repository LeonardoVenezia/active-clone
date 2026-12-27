// Nubefact API (comprobantes electrónicos SUNAT, Perú): https://www.nubefact.com/integracion
// Auth: each account has its own RUTA (https://api.nubefact.com/api/v1/<uuid>) and a TOKEN
// sent as-is in the Authorization header (no "Bearer"). One endpoint, the action travels
// in the body as "operacion".
import { assertOutboundUrl } from "@/lib/net/outbound-url";

export const NOT_CONFIGURED_ERROR =
  "Nubefact RUTA or TOKEN is not configured. Please add them in Project Integrations.";

type Credentials = { NUBEFACT_RUTA?: string; NUBEFACT_TOKEN?: string };

export function hasNubefactCredentials(credentials: Credentials): boolean {
  return Boolean(credentials.NUBEFACT_RUTA && credentials.NUBEFACT_TOKEN);
}

function rutaUrl(credentials: Credentials): string {
  const ruta = (credentials.NUBEFACT_RUTA ?? "").trim().replace(/\/+$/, "");
  if (!ruta) throw new Error(NOT_CONFIGURED_ERROR);
  return /^https?:\/\//i.test(ruta) ? ruta : `https://${ruta}`;
}

export type NubefactResponse = Record<string, unknown> & {
  errors?: string;
  aceptada_por_sunat?: boolean;
  sunat_description?: string;
  sunat_responsecode?: string;
};

/** Posts one operation to the account's RUTA. Nubefact answers 200 even for rejected documents. */
export async function nubefactPost(
  credentials: Credentials,
  body: Record<string, unknown>
): Promise<NubefactResponse> {
  const response = await fetch(assertOutboundUrl(rutaUrl(credentials)), {
    method: "POST",
    headers: {
      Authorization: (credentials.NUBEFACT_TOKEN ?? "").trim(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });

  const raw = await response.text();
  let parsed: unknown = null;
  try {
    parsed = raw.length > 0 ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Nubefact rechazó la RUTA o el TOKEN (HTTP " + response.status + ").");
    }
    const detail =
      parsed && typeof parsed === "object" && "errors" in parsed
        ? String((parsed as { errors?: unknown }).errors ?? "")
        : raw.slice(0, 300);
    throw new Error(detail || `HTTP ${response.status}`);
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Nubefact devolvió una respuesta que no es JSON");
  }
  return parsed as NubefactResponse;
}

/** True when Nubefact accepted the document; otherwise the SUNAT error comes back in `errors`. */
export function nubefactError(response: NubefactResponse): string | null {
  const errors = typeof response.errors === "string" ? response.errors.trim() : "";
  if (errors) return errors;
  if (response.aceptada_por_sunat === false) {
    return String(response.sunat_description ?? "SUNAT rechazó el comprobante");
  }
  return null;
}
