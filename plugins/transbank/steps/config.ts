// Pure Webpay Plus constants and helpers: no server-only import, so tests can
// run outside Next.
//
// Endpoints and headers taken from the official Node SDK
// (TransbankDevelopers/transbank-sdk-nodejs, BSD-3-Clause):
// lib/transbank/common/environment.ts and lib/transbank/common/request_service.ts.
export const TRANSBANK_HOSTS = {
  integration: "https://webpay3gint.transbank.cl",
  production: "https://webpay3g.transbank.cl",
} as const;

export const WEBPAY_ENDPOINT = "/rswebpaytransaction/api/webpay/v1.2";

export const BUY_ORDER_MAX_LENGTH = 26;
export const SESSION_ID_MAX_LENGTH = 61;
export const RETURN_URL_MAX_LENGTH = 255;

export type TransbankEnvironment = keyof typeof TRANSBANK_HOSTS;

export function resolveEnvironment(value?: string): TransbankEnvironment {
  return value === "production" ? "production" : "integration";
}

export function resolveHost(value?: string): string {
  return TRANSBANK_HOSTS[resolveEnvironment(value)];
}

export function buildHeaders(
  commerceCode: string,
  apiKey: string
): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "Tbk-Api-Key-Id": commerceCode,
    "Tbk-Api-Key-Secret": apiKey,
  };
}
