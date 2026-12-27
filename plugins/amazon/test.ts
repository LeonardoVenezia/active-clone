import {
  hasAmazonCredentials,
  NOT_CONFIGURED_ERROR,
  spRequest,
} from "./api";

export async function testAmazon(credentials: Record<string, string>) {
  try {
    if (!hasAmazonCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Pedir los marketplaces donde participa el vendedor prueba las tres cosas
    // de una: el refresh token, la firma AWS y la region elegida.
    await spRequest(credentials, "/sellers/v1/marketplaceParticipations");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
