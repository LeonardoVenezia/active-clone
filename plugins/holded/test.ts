import { hasHoldedCredentials, holdedRequest, NOT_CONFIGURED_ERROR } from "./api";

export async function testHolded(credentials: Record<string, string>) {
  try {
    if (!hasHoldedCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Listar facturas prueba la key y el scope de lectura de ventas.
    await holdedRequest(credentials, "/api/v2/invoices");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
