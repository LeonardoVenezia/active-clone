import "server-only";

export {
  PAYU_API_URLS,
  PAYU_CHECKOUT_URLS,
  type PayuTransactionResult,
  parseTransaction,
  resolveApiUrl,
  resolveCheckoutUrl,
  signatureSource,
} from "./api";

export const NOT_CONFIGURED_ERROR =
  "PayU is not configured. Add the API key, the API login and the merchant id in the integration settings.";

export async function readPayuError(
  response: Response,
  fallback: string
): Promise<string> {
  let detail = "";
  try {
    const body = (await response.json()) as {
      code?: string;
      error?: string;
      transactionResponse?: { responseMessage?: string };
    };
    const message =
      body.error ?? body.transactionResponse?.responseMessage ?? body.code;
    detail = message ? `: ${message}` : "";
  } catch {
    // body was not JSON; keep the status only
  }
  return `${fallback}: HTTP ${response.status}${detail}`;
}
