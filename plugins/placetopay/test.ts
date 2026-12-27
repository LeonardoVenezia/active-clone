// No server-only import here: the plugin index is reachable from a client
// component, so this file has to stay browser-safe. The digest uses Web Crypto,
// which exists in both the browser and Node 18+.

async function buildAuth(
  login: string,
  secretKey: string,
  nonce: string,
  seed: string
) {
  const data = new TextEncoder().encode(nonce + seed + secretKey);
  const hash = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(hash);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return {
    login,
    tranKey: btoa(binary),
    nonce: btoa(nonce),
    seed,
    additional: {},
  };
}

const URLS: Record<string, string> = {
  colombia_test: "https://test.placetopay.com/rest",
  ecuador_test: "https://test.placetopay.ec/rest",
  colombia: "https://checkout.placetopay.com/rest",
  ecuador: "https://checkout.placetopay.ec/rest",
};

export async function testPlacetoPay(credentials: Record<string, string>) {
  try {
    const login = credentials.PLACETOPAY_LOGIN;
    const secretKey = credentials.PLACETOPAY_SECRET_KEY;

    if (!(login && secretKey)) {
      return { success: false, error: "The login and the secret key are required" };
    }

    const environment = credentials.PLACETOPAY_ENVIRONMENT ?? "colombia_test";
    const baseUrl = URLS[environment] ?? URLS.colombia_test;
    const seed = new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    const response = await fetch(`${baseUrl}/api/session/0`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auth: await buildAuth(login, secretKey, nonce, seed) }),
    });

    if (response.status === 401) {
      return {
        success: false,
        error: "PlacetoPay rejected the login or the secret key",
      };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
