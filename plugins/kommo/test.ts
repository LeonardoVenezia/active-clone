import { hasKommoCredentials, kommoRequest, NOT_CONFIGURED_ERROR } from "./api";

export async function testKommo(credentials: Record<string, string>) {
  try {
    if (!hasKommoCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // /account returns the workspace the token belongs to: the cheapest authenticated call.
    const account = (await kommoRequest(credentials, "/account")) as {
      name?: string;
      subdomain?: string;
    };
    if (account?.subdomain && account.subdomain !== credentials.KOMMO_SUBDOMAIN?.trim()) {
      return {
        success: false,
        error: `El token pertenece al workspace "${account.subdomain}", no a "${credentials.KOMMO_SUBDOMAIN}".`,
      };
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
