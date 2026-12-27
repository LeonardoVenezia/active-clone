import { hasSeurCredentials, NOT_CONFIGURED_ERROR, seurToken } from "./api";

export async function testSeur(credentials: Record<string, string>) {
  try {
    if (!hasSeurCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
    await seurToken(credentials);
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
