// Pure PayU LatAm helpers: no server-only import, so the credential test and
// the unit tests run outside Next.
// API endpoint from developers.payulatam.com (API integration, per country);
// the checkout form posts to the PayU web gateway.
export const PAYU_API_URLS = {
  sandbox: "https://sandbox.api.payulatam.com/payments-api/4.0/service.cgi",
  production: "https://api.payulatam.com/payments-api/4.0/service.cgi",
} as const;

export const PAYU_CHECKOUT_URLS = {
  sandbox: "https://sandbox.checkout.payulatam.com/ppp-web-gateway-payu/",
  production: "https://checkout.payulatam.com/ppp-web-gateway-payu/",
} as const;

export function resolveApiUrl(value?: string): string {
  return value === "production" ? PAYU_API_URLS.production : PAYU_API_URLS.sandbox;
}

export function resolveCheckoutUrl(value?: string): string {
  return value === "production"
    ? PAYU_CHECKOUT_URLS.production
    : PAYU_CHECKOUT_URLS.sandbox;
}

/**
 * WebCheckout signature: md5 of apiKey~merchantId~referenceCode~amount~currency,
 * as documented by PayU LatAm. Kept pure (no crypto import) by taking the md5
 * function as an argument, so this module stays browser-safe.
 */
export function signatureSource(
  apiKey: string,
  merchantId: string,
  referenceCode: string,
  amount: string,
  currency: string
): string {
  return [apiKey, merchantId, referenceCode, amount, currency].join("~");
}

export type PayuTransactionResult = {
  id: string;
  state: string;
  responseCode: string;
  responseMessage: string;
  referenceCode: string;
  value: number;
  currency: string;
  authorizationCode: string;
};

type RawTransaction = {
  transactionResponse?: {
    transactionId?: string;
    state?: string;
    responseCode?: string;
    responseMessage?: string;
    operationDate?: string;
    authorizationCode?: string;
    additionalInfo?: { paymentNetworkResponseErrorMessage?: string };
  };
  transaction?: {
    order?: { referenceCode?: string; additionalValues?: Record<string, { value?: number; currency?: string }> };
  };
};

export function parseTransaction(raw: unknown): PayuTransactionResult {
  const data = (raw ?? {}) as RawTransaction;
  const response = data.transactionResponse ?? {};
  const order = data.transaction?.order;
  const txValue = order?.additionalValues?.TX_VALUE;

  return {
    id: response.transactionId ?? "",
    state: response.state ?? "",
    responseCode: response.responseCode ?? "",
    responseMessage: response.responseMessage ?? "",
    referenceCode: order?.referenceCode ?? "",
    value: txValue?.value ?? 0,
    currency: txValue?.currency ?? "",
    authorizationCode: response.authorizationCode ?? "",
  };
}
