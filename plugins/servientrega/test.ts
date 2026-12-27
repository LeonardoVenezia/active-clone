import { hasServientregaCredentials, NOT_CONFIGURED_ERROR, servientregaSoap } from "./soap";

export async function testServientrega(credentials: Record<string, string>) {
  try {
    if (!hasServientregaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
    // A guide query with a dummy number: the service answers, and a wrong login shows up here.
    await servientregaSoap(credentials, "ConsultarGuiasByNumDocumento", "<numeroGuia>0</numeroGuia>");
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
