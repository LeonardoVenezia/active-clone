// Browser-safe: the client bundle imports this file through the plugin index.
//
// dLocal's sandbox only accepts allowlisted IPs, so this check proves the
// endpoint answers and that the signature format is accepted far enough to get
// an authentication answer (401/403) instead of a parse error.
import { formatDate, resolveBaseUrl, signRequest } from "./steps/crypto";

export async function testDlocal(credentials: Record<string, string>) {
  const login = credentials.DLOCAL_LOGIN;
  const transKey = credentials.DLOCAL_TRANS_KEY;
  const secretKey = credentials.DLOCAL_SECRET_KEY;

  if (!(login && transKey && secretKey)) {
    return {
      success: false,
      error: "The x-login, the x-trans-key and the secret key are required",
    };
  }

  const baseUrl = resolveBaseUrl(credentials.DLOCAL_ENVIRONMENT);
  const date = formatDate();
  const signature = await signRequest(login, date, secretKey, "");

  try {
    const response = await fetch(`${baseUrl}/payments-methods?country=CO`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Date": date,
        "X-Login": login,
        "X-Trans-Key": transKey,
        "X-Version": "2.1",
        Authorization: `V2-HMAC-SHA256, Signature: ${signature}`,
      },
    });

    if (response.status === 401 || response.status === 403) {
      return {
        success: false,
        error:
          "dLocal rejected the credentials. Check the login, the trans key and the secret key.",
      };
    }
    if (!response.ok) {
      return { success: false, error: `API error: HTTP ${response.status}` };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
