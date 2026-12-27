import { chatwootProfile, hasChatwootCredentials } from "./api";

export async function testChatwoot(credentials: Record<string, string>) {
  try {
    if (!hasChatwootCredentials(credentials)) {
      return { success: false, error: "CHATWOOT_API_TOKEN and CHATWOOT_ACCOUNT_ID are required" };
    }
    const profile = (await chatwootProfile(credentials)) as { account_id?: number };
    const expected = Number(credentials.CHATWOOT_ACCOUNT_ID);
    if (profile.account_id && expected && profile.account_id !== expected) {
      return {
        success: false,
        error: `El token pertenece a la cuenta ${profile.account_id}, no a ${expected}`,
      };
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
