import { hasShopifyCredentials, NOT_CONFIGURED_ERROR, shopifyGraphql } from "./api";

export async function testShopify(credentials: Record<string, string>) {
  try {
    if (!hasShopifyCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // El nombre de la tienda es la consulta mas barata que prueba el token.
    await shopifyGraphql(credentials, "{ shop { name } }", {});
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
