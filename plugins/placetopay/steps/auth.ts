// Pure PlacetoPay helpers: no server-only import, so tests can run outside Next.
//
// The authentication follows the official Node SDK
// (placetopay-org/sdk-placetopay-node, MIT): tranKey is the base64 of
// sha256(nonce + seed + secretKey), sent with login, nonce and seed.
import crypto from "node:crypto";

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

/** Builds the auth block PlacetoPay expects on every request. */
export function buildAuth(
  login: string,
  secretKey: string,
  options?: { seed?: string; nonce?: string }
): PlacetoPayAuth {
  const nonce = options?.nonce ?? crypto.randomBytes(16).toString("hex");
  const seed = options?.seed ?? new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
  const tranKey = crypto
    .createHash("sha256")
    .update(nonce + seed + secretKey)
    .digest("base64");

  return {
    login,
    tranKey,
    nonce: Buffer.from(nonce, "utf8").toString("base64"),
    seed,
    additional: {},
  };
}
