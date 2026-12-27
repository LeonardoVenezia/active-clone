import { hasNubefactCredentials, nubefactPost, NOT_CONFIGURED_ERROR } from "./api";

export async function testNubefact(credentials: Record<string, string>) {
  try {
    if (!hasNubefactCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // Consulting a document that does not exist proves RUTA + TOKEN without emitting anything:
    // an invalid token answers 401/403, a valid one answers 200 with "no existe".
    await nubefactPost(credentials, {
      operacion: "consultar_comprobante",
      tipo_de_comprobante: 1,
      serie: "FFF1",
      numero: 1,
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
