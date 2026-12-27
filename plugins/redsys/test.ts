import { encryptOrder, signSha256 } from "./steps/shared";

// Redsys has no read-only endpoint that validates a merchant key, so the test
// checks the three things that make a Redsys setup work: the secret key decodes
// as base64, the merchant code has the FUC shape and the signature can be built.
export async function testRedsys(credentials: Record<string, string>) {
  try {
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
      return {
        success: false,
        error: "The merchant code (FUC) must be 9 digits",
      };
    }
    if (!/^\d{3}$/.test(terminal)) {
      return { success: false, error: "The terminal must be 3 digits" };
    }

    const keyBytes = Buffer.from(secretKey, "base64");
    if (keyBytes.length !== 16 && keyBytes.length !== 24) {
      return {
        success: false,
        error:
          "The secret key must be base64 of 16 or 24 bytes; check that you pasted the key, not its password",
      };
    }

    // Builds a signature with a probe order: proves the key works with 3DES and
    // HMAC without sending anything to Redsys.
    encryptOrder(secretKey, "0001");
    signSha256(secretKey, "0001", "e30=");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
