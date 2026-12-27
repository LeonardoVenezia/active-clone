import { deeplRequest, hasDeeplCredentials, NOT_CONFIGURED_ERROR } from "./api";

export async function testDeepl(credentials: Record<string, string>) {
  try {
    if (!hasDeeplCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // /usage es gratis y prueba la clave sin gastar caracteres.
    await deeplRequest(credentials, "GET", "/usage");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
