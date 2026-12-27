import {
  hasSendgridCredentials,
  NOT_CONFIGURED_ERROR,
  sendgridRequest,
} from "./api";

export async function testSendgrid(credentials: Record<string, string>) {
  try {
    if (!hasSendgridCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await sendgridRequest(credentials, "GET", "/templates?page_size=1");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
