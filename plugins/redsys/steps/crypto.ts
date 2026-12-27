// Pure Redsys helpers: no server-only import and no Node modules, so this file
// runs both inside the workflow sandbox (where node:crypto does not exist) and
// in the browser-side test harness.
//
// Gateway URLs and the HMAC_SHA256_V1 signature were read from redsys-easy
// (javiertury/redsys-easy, MIT License) — src/client.ts for the URLs and
// src/crypto.ts for the algorithm — and reimplemented here on top of Web Crypto
// plus a local 3DES, because Web Crypto has no 3DES.
import { desEde3CbcEncrypt } from "@/lib/steps/legacy-crypto";
import { fromBase64, hmacSha256Base64, toBase64 } from "@/lib/steps/signatures";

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

/** 3DES-CBC over the order number with the merchant key, first 8 bytes used. */
export function encryptOrder(merchantKeyBase64: string, order: string): Uint8Array {
  const key = fromBase64(merchantKeyBase64);
  const message = new TextEncoder().encode(order);
  const encrypted = desEde3CbcEncrypt(key, message);
  return encrypted.slice(0, Math.ceil(message.length / 8) * 8);
}

/** HMAC_SHA256_V1 signature over the base64 merchant parameters. */
export async function signSha256(
  merchantKeyBase64: string,
  order: string,
  merchantParameters: string
): Promise<string> {
  const orderKey = encryptOrder(merchantKeyBase64, order);
  return hmacSha256Base64(orderKey, merchantParameters);
}

/** Constant-time comparison; Redsys may send base64 or base64url. */
export function signaturesMatch(expected: string, received: string): boolean {
  const a = fromBase64(expected.replace(/-/g, "+").replace(/_/g, "/"));
  const b = fromBase64(received.replace(/-/g, "+").replace(/_/g, "/"));
  if (a.length !== b.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a[index] ^ b[index];
  }
  return difference === 0;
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
  const json = new TextDecoder().decode(
    fromBase64(parameters.replace(/-/g, "+").replace(/_/g, "/"))
  );
  return JSON.parse(json) as Record<string, string>;
}

export { toBase64 };
