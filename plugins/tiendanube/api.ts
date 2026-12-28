// Tiendanube API: https://tiendanube.github.io/api-documentation/
export const TIENDANUBE_API_VERSION = "2025-03";
export const TIENDANUBE_API_URL = `https://api.tiendanube.com/${TIENDANUBE_API_VERSION}`;
// Tiendanube asks every request to identify the app.
export const TIENDANUBE_USER_AGENT = "active-clone (leovenezia@outlook.com.ar)";

export function storeUrl(storeId: string, path: string): string {
  return `${TIENDANUBE_API_URL}/${encodeURIComponent(storeId)}${path}`;
}

export function authHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    "User-Agent": TIENDANUBE_USER_AGENT,
    "Content-Type": "application/json",
  };
}

type TiendanubeErrorBody = {
  description?: string;
  message?: string;
  [field: string]: unknown;
};

export async function readTiendanubeError(
  response: Response,
  fallback: string
): Promise<string> {
  try {
    const body = (await response.json()) as TiendanubeErrorBody;
    return (
      body.description ||
      body.message ||
      `HTTP ${response.status}: ${fallback}`
    );
  } catch {
    return `HTTP ${response.status}: ${fallback}`;
  }
}

export const NOT_CONFIGURED_ERROR =
  "Tiendanube access token or store ID is not configured. Please add them in Project Integrations.";

/* ------------------------------- Cupones ------------------------------- */

export type CouponInput = {
  code?: string;
  type?: string;
  value?: string;
  startDate?: string;
  endDate?: string;
  maxUses?: string;
  minPrice?: string;
  includesShipping?: string;
};

export const TYPES = new Set(["percentage", "absolute", "shipping"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function buildCoupon(input: CouponInput):
  | { body: Record<string, unknown> }
  | { error: string } {
  const code = (input.code ?? "").trim();
  if (!code) {
    return { error: "Falta el codigo del cupon" };
  }
  const type = (input.type ?? "").trim().toLowerCase();
  if (!TYPES.has(type)) {
    return { error: 'El tipo tiene que ser "percentage", "absolute" o "shipping"' };
  }
  const body: Record<string, unknown> = { code, type };
  const value = Number(input.value);
  if (type === "shipping") {
    // El cupon de envio gratis no lleva valor de descuento.
    if (input.value && input.value.trim() && value !== 0) {
      return { error: "Un cupon de envio gratis no lleva valor" };
    }
  } else {
    if (!Number.isFinite(value) || value <= 0) {
      return { error: "El valor del descuento tiene que ser mayor a 0" };
    }
    if (type === "percentage" && value > 100) {
      return { error: "Un porcentaje no puede ser mayor a 100" };
    }
    body.value = input.value?.trim();
  }
  const startDate = (input.startDate ?? "").trim();
  if (startDate) {
    if (!ISO_DATE.test(startDate)) {
      return { error: "La fecha de inicio tiene que venir como yyyy-MM-dd" };
    }
    body.start_date = startDate;
  }
  const endDate = (input.endDate ?? "").trim();
  if (endDate) {
    if (!ISO_DATE.test(endDate)) {
      return { error: "La fecha de fin tiene que venir como yyyy-MM-dd" };
    }
    body.end_date = endDate;
  }
  const maxUses = Number(input.maxUses);
  if (Number.isFinite(maxUses) && maxUses > 0) {
    body.max_uses = Math.floor(maxUses);
  }
  const minPrice = Number(input.minPrice);
  if (Number.isFinite(minPrice) && minPrice > 0) {
    body.min_price = input.minPrice?.trim();
  }
  if ((input.includesShipping ?? "").trim().toLowerCase() === "true") {
    body.includes_shipping = true;
  }
  return { body };
}
