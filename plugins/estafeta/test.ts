import { encaminoRequest, hasEstafetaCredentials, NOT_CONFIGURED_ERROR } from "./api";

export async function testEstafeta(credentials: Record<string, string>) {
  try {
    if (!hasEstafetaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
    // A quote between two known postal codes: 401/403 mean the keys are wrong.
    await encaminoRequest(credentials, "POST", "/rate/label", {
      zip_origin: "44100",
      zip_destination: "06600",
      state_destination: "Ciudad de Mexico",
      packages: [{ type: "Caja", measurement: "cm", weight: 1, length: 20, height: 10, width: 15 }],
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
