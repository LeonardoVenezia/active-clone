import {
  hasMailchimpCredentials,
  mailchimpRequest,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testMailchimp(credentials: Record<string, string>) {
  try {
    if (!hasMailchimpCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Una lista de 1 prueba key, datacenter y permisos en una sola llamada.
    await mailchimpRequest(credentials, "GET", "/lists", { query: { count: 1 } });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
