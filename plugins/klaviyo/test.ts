import {
  hasKlaviyoCredentials,
  klaviyoRequest,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testKlaviyo(credentials: Record<string, string>) {
  try {
    if (!hasKlaviyoCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Una lista de 1 prueba key, revision y scope de lectura.
    await klaviyoRequest(credentials, "GET", "/lists?page[size]=1");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
