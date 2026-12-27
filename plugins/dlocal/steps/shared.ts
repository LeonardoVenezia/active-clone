import "server-only";

export {
  API_VERSION,
  type DlocalEnvironment,
  authorizationHeader,
  formatDate,
  resolveBaseUrl,
  resolveEnvironment,
  signRequest,
} from "./crypto";

export const NOT_CONFIGURED_ERROR =
  "dLocal is not configured. Add the x-login, the x-trans-key and the secret key in the integration settings.";

export type DlocalHeaders = Record<string, string>;

/** Headers every signed dLocal call carries. */
export function signedHeaders(
  login: string,
  transKey: string,
  date: string,
  signature: string
): DlocalHeaders {
  return {
    "Content-Type": "application/json",
    "User-Agent": "Instinct / 1.0",
    "X-Date": date,
    "X-Login": login,
    "X-Trans-Key": transKey,
    "X-Version": "2.1",
    Authorization: `V2-HMAC-SHA256, Signature: ${signature}`,
  };
}

/** dLocal answers errors as { code, message } or { message }. */
export async function readDlocalError(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { code?: number; message?: string };
    if (body?.message) {
      return body.code ? `${fallback}: ${body.message} (code ${body.code})` : `${fallback}: ${body.message}`;
    }
  } catch {
    // keep the fallback
  }
  return `${fallback} (HTTP ${response.status})`;
}
