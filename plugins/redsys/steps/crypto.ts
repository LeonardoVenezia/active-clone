// Pure Redsys helpers: no server-only import, so tests can run outside Next.
//
// Gateway URLs and the HMAC_SHA256_V1 signature were read from redsys-easy
// (javiertury/redsys-easy, MIT License) — src/client.ts for the URLs and
// src/crypto.ts for the algorithm — and reimplemented here with node:crypto.
import crypto from "node:crypto";

export const REDSYS_URLS = {
  sandbox: "https://sis-t.redsys.es:25443/sis/realizarPago",
  production: "https://sis.redsys.es/sis/realizarPago",
} as const;

export const SIGNATURE_VERSION = "HMAC_SHA256_V1";

export type RedsysEnvironment = keyof typeof REDSYS_URLS;

export function resolveEnvironment(value?: string): RedsysEnvironment {
  return value === "production" ? "production" : "sandbox";
}

export function resolveUrl(value?: string): string {
  return REDSYS_URLS[resolveEnvironment(value)];
}

/** Rounds up to the next 8-byte block with zeros, as Redsys expects. */
function zeroPad(buffer: Buffer, blockSize: number): Buffer {
  const pad = Buffer.alloc((blockSize - (buffer.length % blockSize)) % blockSize, 0);
  return Buffer.concat([buffer, pad]);
}

/** 3DES-CBC over the order number, with the merchant key as the key. */
export function encryptOrder(merchantKeyBase64: string, order: string): Buffer {
  const key = Buffer.from(merchantKeyBase64, "base64");
  const iv = Buffer.alloc(8, 0);
  const message = Buffer.from(order, "utf8");
  const padded = zeroPad(message, 8);
  const cipher = crypto.createCipheriv("des-ede3-cbc", key, iv);
  cipher.setAutoPadding(false);
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final()]);
  return encrypted.subarray(0, Math.ceil(message.length / 8) * 8);
}

/** HMAC_SHA256_V1 signature over the base64 merchant parameters. */
export function signSha256(
  merchantKeyBase64: string,
  order: string,
  merchantParameters: string
): string {
  const orderKey = encryptOrder(merchantKeyBase64, order);
  return crypto
    .createHmac("sha256", orderKey)
    .update(merchantParameters)
    .digest("base64");
}

/** Constant-time comparison; Redsys may send base64 or base64url. */
export function signaturesMatch(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "base64");
  const b = Buffer.from(received, "base64");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Redsys works in cents, with no decimal separator. */
export function toCents(amount: string): number | null {
  const clean = amount?.toString().trim().replace(",", ".");
  if (!clean) {
    return null;
  }
  const value = Number(clean);
  if (!(Number.isFinite(value) && value > 0)) {
    return null;
  }
  return Math.round(value * 100);
}

export function decodeMerchantParameters(parameters: string): Record<string, string> {
  const json = Buffer.from(parameters, "base64").toString("utf8");
  return JSON.parse(json) as Record<string, string>;
}
