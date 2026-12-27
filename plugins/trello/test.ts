import { hasTrelloCredentials, NOT_CONFIGURED_ERROR, trelloRequest } from "./api";

export async function testTrello(credentials: Record<string, string>) {
  try {
    if (!hasTrelloCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    await trelloRequest(credentials, "GET", "/members/me", { query: { fields: "username" } });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
