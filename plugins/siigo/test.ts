import { hasSiigoCredentials, NOT_CONFIGURED_ERROR, siigoAuth } from "./api";

export async function testSiigo(credentials: Record<string, string>) {
  try {
    if (!hasSiigoCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Pedir el token prueba usuario, access key y Partner-Id de una sola vez.
    await siigoAuth(credentials);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
