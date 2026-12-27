import {
  clickupRequest,
  hasClickupCredentials,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testClickup(credentials: Record<string, string>) {
  try {
    if (!hasClickupCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await clickupRequest(credentials, "GET", "/team");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
