import {
  hasWordpressCredentials,
  NOT_CONFIGURED_ERROR,
  wordpressRequest,
} from "./api";

export async function testWordpress(credentials: Record<string, string>) {
  try {
    if (!hasWordpressCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // /users/me exige autenticacion: prueba URL, usuario y contrasena juntos.
    await wordpressRequest(credentials, "GET", "/users/me");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
