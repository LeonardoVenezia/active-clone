import { etsyRequest, hasEtsyCredentials, NOT_CONFIGURED_ERROR } from "./api";

export async function testEtsy(credentials: Record<string, string>) {
  try {
    if (!hasEtsyCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Pedir el propio usuario prueba el header x-api-key completo. Etsy lo
    // rechaza con 401 si falta el shared secret o la keystring.
    await etsyRequest(credentials, "/openapi-ping");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
