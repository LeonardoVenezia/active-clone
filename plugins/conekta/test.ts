import { CONEKTA_API_URL, buildHeaders } from "./steps/api";

// Reads the first page of orders: a 401 means the private key is wrong, and an
// empty list is a valid answer for a new account.
export async function testConekta(credentials: Record<string, string>) {
  try {
    const privateKey = credentials.CONEKTA_PRIVATE_KEY;
    if (!privateKey) {
      return { success: false, error: "The private key is required" };
    }

    const response = await fetch(`${CONEKTA_API_URL}/orders?limit=1`, {
      method: "GET",
      headers: buildHeaders(privateKey),
    });

    if (response.status === 401) {
      return { success: false, error: "Conekta rejected the private key" };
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
