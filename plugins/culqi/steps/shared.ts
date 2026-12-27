import "server-only";

export {
  CULQI_API_URL,
  type ChargeResult,
  buildHeaders,
  parseCharge,
} from "./api";

export const NOT_CONFIGURED_ERROR =
  "Culqi is not configured. Add the private key of your Culqi account in the integration settings.";

export async function readCulqiError(
  response: Response,
  fallback: string
): Promise<string> {
  if (response.status === 401) {
    return `${fallback}: Culqi rejected the private key (HTTP 401).`;
  }
  let detail = "";
  try {
    const body = (await response.json()) as {
      user_message?: string;
      merchant_message?: string;
    };
    const message = body.user_message ?? body.merchant_message;
    detail = message ? `: ${message}` : "";
  } catch {
    // body was not JSON; keep the status only
  }
  return `${fallback}: HTTP ${response.status}${detail}`;
}
