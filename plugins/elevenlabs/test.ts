import {
  elevenlabsRequest,
  hasElevenlabsCredentials,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testElevenlabs(credentials: Record<string, string>) {
  try {
    if (!hasElevenlabsCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await elevenlabsRequest(credentials, "GET", "/user");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
