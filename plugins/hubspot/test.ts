import {
  hasHubspotCredentials,
  hubspotRequest,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testHubspot(credentials: Record<string, string>) {
  try {
    if (!hasHubspotCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await hubspotRequest(credentials, "GET", "/crm/v3/objects/contacts?limit=1");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
