// Pure Conekta helpers: no server-only import, so tests can run outside Next.
//
// Base URL and auth from the public OpenAPI spec
// (conekta/openapi, MIT-LICENSE): servers.url and the bearer scheme.
export const CONEKTA_API_URL = "https://api.conekta.io";
export const CONEKTA_MEDIA_TYPE = "application/vnd.conekta-v2.1.0+json";

export function buildHeaders(privateKey: string): Record<string, string> {
  return {
    Accept: CONEKTA_MEDIA_TYPE,
    "Content-Type": "application/json",
    Authorization: `Bearer ${privateKey}`,
  };
}

export type OrderResult = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  paymentStatus: string;
  checkoutUrl: string;
};

type RawOrder = {
  id?: string;
  status?: string;
  amount?: number;
  currency?: string;
  payment_status?: string;
  checkout?: { url?: string };
};

export function parseOrder(raw: unknown): OrderResult {
  const data = (raw ?? {}) as RawOrder;
  return {
    id: data.id ?? "",
    status: data.status ?? "",
    amount: data.amount ?? 0,
    currency: data.currency ?? "",
    paymentStatus: data.payment_status ?? "",
    checkoutUrl: data.checkout?.url ?? "",
  };
}
