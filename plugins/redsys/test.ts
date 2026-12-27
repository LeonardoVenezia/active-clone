// Redsys has no read-only endpoint that validates a merchant key, so this test
// checks the shape of the credentials without touching the network and without
// importing anything server-only: the client bundle imports this file through
// the plugin index.
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

export async function testRedsys(credentials: Record<string, string>) {
  const merchantCode = credentials.REDSYS_MERCHANT_CODE?.trim();
  const terminal = credentials.REDSYS_TERMINAL?.trim();
  const secretKey = credentials.REDSYS_SECRET_KEY?.trim();

  if (!(merchantCode && terminal && secretKey)) {
    return {
      success: false,
      error: "The merchant code, the terminal and the secret key are required",
    };
  }
  if (!/^\d{9}$/.test(merchantCode)) {
    return { success: false, error: "The merchant code (FUC) must be 9 digits" };
  }
  if (!/^\d{3}$/.test(terminal)) {
    return { success: false, error: "The terminal must be 3 digits" };
  }
  if (!BASE64_REGEX.test(secretKey)) {
    return {
      success: false,
      error: "The secret key must be base64; check that you pasted the key, not its password",
    };
  }
  const padded = secretKey.replace(/=+$/, "");
  const bytes = Math.floor((padded.length * 3) / 4);
  if (bytes !== 16 && bytes !== 24) {
    return {
      success: false,
      error: "The secret key must decode to 16 or 24 bytes, the sizes Redsys uses",
    };
  }

  return { success: true };
}
