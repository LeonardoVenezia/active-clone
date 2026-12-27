import {
  hasTwilioCredentials,
  NOT_CONFIGURED_ERROR,
  twilioRequest,
} from "./api";

export async function testTwilio(credentials: Record<string, string>) {
  try {
    if (!hasTwilioCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await twilioRequest(credentials, "GET", ".json");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
