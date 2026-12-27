import { chilexpressRequest, hasChilexpressCredentials, NOT_CONFIGURED_ERROR } from "./api";

export async function testChilexpress(credentials: Record<string, string>) {
  try {
    if (!hasChilexpressCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    // A real quote between two known counties: a wrong key answers 401/403, a
    // key that is not subscribed to the rating API answers the same way.
    await chilexpressRequest(credentials, "/rating/api/v1.0/rates/courier", {
      originCountyCode: "PUDA",
      destinationCountyCode: "STGO",
      package: { weight: 1, height: "10", width: "10", length: "10" },
      productType: 3,
      contentType: 1,
      declaredworth: 1000,
      deliveryTime: 0,
    });
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
