// Signature helpers for workflow steps.
//
// Steps run in the workflow sandbox, which has no Node modules: node:crypto is
// not available there. These helpers use Web Crypto, which is part of the
// runtime, and stay pure so they can be unit tested outside Next.

/** SHA-256 of a UTF-8 string, as lowercase hex. */
export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** SHA-256 of a UTF-8 string, as base64. */
export async function sha256Base64(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toBase64(new Uint8Array(digest));
}

/** HMAC-SHA256 of a UTF-8 string, as base64, with a raw-bytes key. */
export async function hmacSha256Base64(
  key: Uint8Array,
  value: string
): Promise<string> {
  return toBase64(await hmacSha256(key, value));
}

/** Raw HMAC-SHA256 bytes of a UTF-8 string, with a raw-bytes key. */
export async function hmacSha256(
  key: Uint8Array,
  value: string
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key as unknown as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(value)
  );
  return new Uint8Array(signature);
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** HMAC-SHA256 of a UTF-8 string, as lowercase hex, with a raw-bytes key. */
export async function hmacSha256Hex(
  key: Uint8Array,
  value: string
): Promise<string> {
  const signature = await hmacSha256(key, value);
  return Array.from(signature)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
