// Pure Culqi helpers: no server-only import, so the credential test and the
// unit tests run outside Next. Base URL and auth from docs.culqi.com.
export const CULQI_API_URL = "https://api.culqi.com/v2";

export function buildHeaders(privateKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${privateKey}`,
  };
}

export type ChargeResult = {
  id: string;
  outcome: string;
  amount: number;
  currencyCode: string;
  email: string;
  description: string;
  referenceCode: string;
};

type RawCharge = {
  id?: string;
  outcome?: { type?: string };
  amount?: number;
  currency_code?: string;
  email?: string;
  description?: string;
  reference_code?: string;
};

export function parseCharge(raw: unknown): ChargeResult {
  const data = (raw ?? {}) as RawCharge;
  return {
    id: data.id ?? "",
    outcome: data.outcome?.type ?? "",
    amount: data.amount ?? 0,
    currencyCode: data.currency_code ?? "",
    email: data.email ?? "",
    description: data.description ?? "",
    referenceCode: data.reference_code ?? "",
  };
}
