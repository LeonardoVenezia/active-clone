import "server-only";

export {
  BUY_ORDER_MAX_LENGTH,
  RETURN_URL_MAX_LENGTH,
  SESSION_ID_MAX_LENGTH,
  TRANSBANK_HOSTS,
  type TransbankEnvironment,
  WEBPAY_ENDPOINT,
  buildHeaders,
  resolveEnvironment,
  resolveHost,
} from "./config";

export const NOT_CONFIGURED_ERROR =
  "Transbank is not configured. Add the Webpay Plus commerce code and API key in the integration settings.";

/**
 * Reads a Webpay error body. The API answers with `{ error_message }` on
 * validation errors and with an empty body on 401/404, so the status is the
 * only signal there.
 */
export async function readTransbankError(
  response: Response,
  fallback: string
): Promise<string> {
  if (response.status === 401) {
    return `${fallback}: the commerce code or the API key was rejected (HTTP 401).`;
  }
  if (response.status === 404) {
    return `${fallback}: the transaction token does not exist (HTTP 404).`;
  }
  let detail = "";
  try {
    const body = (await response.json()) as { error_message?: string };
    detail = body.error_message ? `: ${body.error_message}` : "";
  } catch {
    // body was not JSON; keep the status only
  }
  return `${fallback}: HTTP ${response.status}${detail}`;
}
