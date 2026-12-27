import { bsaleRequest, hasBsaleCredentials, NOT_CONFIGURED_ERROR } from "./api";

export async function testBsale(credentials: Record<string, string>) {
  try {
    if (!hasBsaleCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // One client is the cheapest read that proves the token and the instance.
    await bsaleRequest(credentials, "GET", "/clients.json", { limit: 1 });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
