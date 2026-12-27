import "server-only";

export {
  WOMPI_URLS,
  type TransactionResult,
  type WompiEnvironment,
  buildHeaders,
  parseTransaction,
  resolveBaseUrl,
} from "./api";

export const NOT_CONFIGURED_ERROR =
  "Wompi is not configured. Add the public key, the private key and the integrity secret in the integration settings.";

export async function readWompiError(
  response: Response,
  fallback: string
): Promise<string> {
  if (response.status === 401) {
    return `${fallback}: Wompi rejected the key (HTTP 401).`;
  }
  let detail = "";
  try {
    const body = (await response.json()) as { error?: { reason?: string } };
    detail = body.error?.reason ? `: ${body.error.reason}` : "";
  } catch {
    // body was not JSON; keep the status only
  }
  return `${fallback}: HTTP ${response.status}${detail}`;
}
