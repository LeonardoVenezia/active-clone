import {
  airtableRequest,
  hasAirtableCredentials,
  NOT_CONFIGURED_ERROR,
} from "./api";

export async function testAirtable(credentials: Record<string, string>) {
  try {
    if (!hasAirtableCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Sin base ni tabla, el listado de bases prueba el token y sus scopes.
    await airtableRequest(credentials, "GET", "/meta/bases");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
