import { hasNotionCredentials, NOT_CONFIGURED_ERROR, notionRequest } from "./api";

export async function testNotion(credentials: Record<string, string>) {
  try {
    if (!hasNotionCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // /users/me es la llamada mas barata que prueba el token.
    await notionRequest(credentials, "GET", "/users/me");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
