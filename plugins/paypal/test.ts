import { hasPaypalCredentials, NOT_CONFIGURED_ERROR, paypalToken } from "./api";

export async function testPaypal(credentials: Record<string, string>) {
  try {
    if (!hasPaypalCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // El token de client credentials prueba client id, secret y entorno.
    await paypalToken(credentials);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
