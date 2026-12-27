import { falabellaRequest, hasFalabellaCredentials, NOT_CONFIGURED_ERROR } from "./api";

export async function testFalabella(credentials: Record<string, string>) {
  try {
    if (!hasFalabellaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
    // GetProducts with a limit of one: the signature is what this proves.
    await falabellaRequest(credentials, "GetProducts", { Limit: "1", Filter: "all" });
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
