import { WEBPAY_ENDPOINT, buildHeaders, resolveHost } from "./steps/shared";

// Webpay has no read-only endpoint that validates credentials, so the test asks
// for a token that cannot exist. A 401 means the commerce code or the API key
// is wrong; any other answer means the credentials were accepted.
const UNKNOWN_TOKEN = "0000000000000000000000000000000000000000000000000000000000000000";

export async function testTransbank(credentials: Record<string, string>) {
  try {
    const commerceCode = credentials.TRANSBANK_COMMERCE_CODE;
    const apiKey = credentials.TRANSBANK_API_KEY;

    if (!(commerceCode && apiKey)) {
      return {
        success: false,
        error: "The commerce code and the API key are required",
      };
    }

    const host = resolveHost(credentials.TRANSBANK_ENVIRONMENT);
    const response = await fetch(
      `${host}${WEBPAY_ENDPOINT}/transactions/${UNKNOWN_TOKEN}`,
      { method: "GET", headers: buildHeaders(commerceCode, apiKey) }
    );

    if (response.status === 401) {
      return {
        success: false,
        error: "Transbank rejected the commerce code or the API key",
      };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
