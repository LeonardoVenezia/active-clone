import {
  hasJotformCredentials,
  jotformRequest,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testJotform(credentials: Record<string, string>) {
  try {
    if (!hasJotformCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await jotformRequest(credentials, "/user?limit=1");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
