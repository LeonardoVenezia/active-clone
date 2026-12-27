import { hasWooCredentials, NOT_CONFIGURED_ERROR, wooRequest } from "./api";

export async function testWoocommerce(credentials: Record<string, string>) {
  try {
    if (!hasWooCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Un pedido es la lectura mas barata que prueba URL, key y secret juntos.
    await wooRequest(credentials, "GET", "/orders", { query: { per_page: 1 } });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
