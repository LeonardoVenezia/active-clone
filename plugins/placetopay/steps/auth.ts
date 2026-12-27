// Pure PlacetoPay helpers: no server-only import, so tests can run outside Next.
//
// The authentication follows the official Node SDK
// (placetopay-org/sdk-placetopay-node, MIT): tranKey is the base64 of
// sha256(nonce + seed + secretKey), sent with login, nonce and seed.
import { sha256Base64, toBase64 } from "@/lib/steps/signatures";

export const PLACETOPAY_URLS = {
  colombia_test: "https://test.placetopay.com/rest",
  ecuador_test: "https://test.placetopay.ec/rest",
  colombia: "https://checkout.placetopay.com/rest",
  ecuador: "https://checkout.placetopay.ec/rest",
} as const;

export type PlacetoPayEnvironment = keyof typeof PLACETOPAY_URLS;

export function resolveEnvironment(value?: string): PlacetoPayEnvironment {
  if (value && value in PLACETOPAY_URLS) {
    return value as PlacetoPayEnvironment;
  }
  return "colombia_test";
}

export function resolveBaseUrl(value?: string): string {
  return PLACETOPAY_URLS[resolveEnvironment(value)];
}

export type PlacetoPayAuth = {
  login: string;
  tranKey: string;
  nonce: string;
  seed: string;
  additional: Record<string, never>;
};

/** 16 random bytes as hex, from Web Crypto (no node:crypto in steps). */
function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Builds the auth block PlacetoPay expects on every request. */
export async function buildAuth(
  login: string,
  secretKey: string,
  options?: { seed?: string; nonce?: string }
): Promise<PlacetoPayAuth> {
  const nonce = options?.nonce ?? randomNonce();
  const seed = options?.seed ?? new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
  const tranKey = await sha256Base64(nonce + seed + secretKey);

  return {
    login,
    tranKey,
    nonce: toBase64(new TextEncoder().encode(nonce)),
    seed,
    additional: {},
  };
}
