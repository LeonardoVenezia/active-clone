import { facturamaRequest, hasFacturamaCredentials } from "./api";

export async function testFacturama(credentials: Record<string, string>) {
  try {
    if (!hasFacturamaCredentials(credentials)) {
      return { success: false, error: "FACTURAMA_USER and FACTURAMA_PASSWORD are required" };
    }
    // Listing page 0 is the cheapest authenticated call: it does not consume folios.
    await facturamaRequest(credentials, "/cfdi?type=issued&page=0");
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
