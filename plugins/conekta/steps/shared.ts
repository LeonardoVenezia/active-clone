import "server-only";

export {
  CONEKTA_API_URL,
  CONEKTA_MEDIA_TYPE,
  type OrderResult,
  buildHeaders,
  parseOrder,
} from "./api";

export const NOT_CONFIGURED_ERROR =
  "Conekta is not configured. Add the private key of your Conekta account in the integration settings.";

export async function readConektaError(
  response: Response,
  fallback: string
): Promise<string> {
  if (response.status === 401) {
    return `${fallback}: Conekta rejected the private key (HTTP 401).`;
  }
  let detail = "";
  try {
    const body = (await response.json()) as {
      details?: Array<{ message?: string }>;
      message?: string;
    };
    const message = body.details?.[0]?.message ?? body.message;
    detail = message ? `: ${message}` : "";
  } catch {
    // body was not JSON; keep the status only
  }
  return `${fallback}: HTTP ${response.status}${detail}`;
}
