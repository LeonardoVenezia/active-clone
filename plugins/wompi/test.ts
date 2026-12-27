// Browser-safe: the client bundle imports this file through the plugin index.
const URLS: Record<string, string> = {
  sandbox: "https://sandbox.wompi.co/v1",
  production: "https://production.wompi.co/v1",
};

export async function testWompi(credentials: Record<string, string>) {
  try {
    const publicKey = credentials.WOMPI_PUBLIC_KEY;
    if (!publicKey) {
      return { success: false, error: "The public key is required" };
    }

    const baseUrl = URLS[credentials.WOMPI_ENVIRONMENT ?? "sandbox"] ?? URLS.sandbox;
    const response = await fetch(
      `${baseUrl}/merchants/${encodeURIComponent(publicKey)}`,
      { method: "GET", headers: { Authorization: `Bearer ${publicKey}` } }
    );

    if (response.status === 401) {
      return { success: false, error: "Wompi rejected the public key" };
    }
    if (!response.ok) {
      return { success: false, error: `API error: HTTP ${response.status}` };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
