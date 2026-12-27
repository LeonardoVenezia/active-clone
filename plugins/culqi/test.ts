// Browser-safe: the client bundle imports this file through the plugin index.
// Reads a charge that cannot exist: a 401 means the key is wrong, a 404 means
// the key was accepted.
const CULQI_API_URL = "https://api.culqi.com/v2";

export async function testCulqi(credentials: Record<string, string>) {
  try {
    const privateKey = credentials.CULQI_PRIVATE_KEY;
    if (!privateKey) {
      return { success: false, error: "The private key is required" };
    }

    const response = await fetch(`${CULQI_API_URL}/charges/ch_test_instinct`, {
      method: "GET",
      headers: { Authorization: `Bearer ${privateKey}` },
    });

    if (response.status === 401) {
      return { success: false, error: "Culqi rejected the private key" };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
