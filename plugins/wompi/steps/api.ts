// Pure Wompi helpers: no server-only import, so the credential test and the
// unit tests run outside Next. Hosts from docs.wompi.co (ambientes y llaves).
export const WOMPI_URLS = {
  sandbox: "https://sandbox.wompi.co/v1",
  production: "https://production.wompi.co/v1",
} as const;

export type WompiEnvironment = keyof typeof WOMPI_URLS;

export function resolveBaseUrl(value?: string): string {
  return value === "production" ? WOMPI_URLS.production : WOMPI_URLS.sandbox;
}

export function buildHeaders(key: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${key}`,
  };
}

export type TransactionResult = {
  id: string;
  status: string;
  reference: string;
  amountInCents: number;
  currency: string;
  paymentMethodType: string;
  statusMessage: string;
};

type RawTransaction = {
  data?: {
    id?: string;
    status?: string;
    reference?: string;
    amount_in_cents?: number;
    currency?: string;
    payment_method_type?: string;
    status_message?: string;
  };
};

export function parseTransaction(raw: unknown): TransactionResult {
  const data = ((raw ?? {}) as RawTransaction).data ?? {};
  return {
    id: data.id ?? "",
    status: data.status ?? "",
    reference: data.reference ?? "",
    amountInCents: data.amount_in_cents ?? 0,
    currency: data.currency ?? "",
    paymentMethodType: data.payment_method_type ?? "",
    statusMessage: data.status_message ?? "",
  };
}
