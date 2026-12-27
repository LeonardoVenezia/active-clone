import { brevoRequest, hasBrevoCredentials, NOT_CONFIGURED_ERROR } from "./api";

export async function testBrevo(credentials: Record<string, string>) {
  try {
    if (!hasBrevoCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await brevoRequest(credentials, "GET", "/account");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
