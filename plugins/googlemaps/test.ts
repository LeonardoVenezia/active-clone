import {
  GEOCODE_API,
  googlemapsGet,
  hasGooglemapsCredentials,
  NOT_CONFIGURED_ERROR,
  parseGeocode,
  statusMessage,
} from "./api";

export async function testGooglemaps(credentials: Record<string, string>) {
  try {
    if (!hasGooglemapsCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    const raw = (await googlemapsGet(credentials, GEOCODE_API, {
      address: "Obelisco, Buenos Aires",
    })) as { status?: string };
    const message = statusMessage(String(raw?.status ?? ""));
    if (message) {
      return { success: false, error: message };
    }
    parseGeocode(raw);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
