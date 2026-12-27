import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "./api";

export async function testJumpseller(credentials: Record<string, string>) {
  try {
    if (!hasJumpsellerCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // GET /store/info.json is the cheapest read: it needs no store data to answer.
    await jumpsellerRequest(credentials, "GET", "/store/info.json");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
