import { hasPrestashopCredentials, NOT_CONFIGURED_ERROR, prestashopRequest } from "./api";

export async function testPrestashop(credentials: Record<string, string>) {
  try {
    if (!hasPrestashopCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // One order is the cheapest read that proves URL, key and permission.
    await prestashopRequest(credentials, "GET", "/orders", { limit: 1 });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
