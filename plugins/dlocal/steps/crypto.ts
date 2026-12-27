// Pure dLocal signature helpers: no server-only import and no Node modules, so
// this file runs inside the workflow sandbox and in the browser-side test
// harness.
//
// The algorithm comes from dLocal's own documentation and starter code:
// https://docs.dlocal.com/docs/generate-signature and
// github.com/dlocal/starter-code-examples (Go and Python examples) — the
// signature is the lowercase hex HMAC-SHA256, with the secret key as key, of
// x-login + x-date + request body, sent as
// "V2-HMAC-SHA256, Signature: <hex>".
import { hmacSha256Hex } from "@/lib/steps/signatures";

export const DLOCAL_URLS = {
  sandbox: "https://sandbox.dlocal.com",
  production: "https://api.dlocal.com",
} as const;

export const API_VERSION = "2.1";

export type DlocalEnvironment = keyof typeof DLOCAL_URLS;

export function resolveEnvironment(value?: string): DlocalEnvironment {
  return value === "production" ? "production" : "sandbox";
}

export function resolveBaseUrl(value?: string): string {
  return DLOCAL_URLS[resolveEnvironment(value)];
}

/** ISO8601 in UTC with milliseconds, the format dLocal expects in X-Date. */
export function formatDate(date: Date = new Date()): string {
  return date.toISOString().replace(/\.(\d{3})Z$/, ".$1Z");
}

/** The signature dLocal expects: hex HMAC-SHA256 of login + date + body. */
export async function signRequest(
  login: string,
  date: string,
  secretKey: string,
  body: string
): Promise<string> {
  return hmacSha256Hex(new TextEncoder().encode(secretKey), login + date + body);
}

export function authorizationHeader(signature: string): string {
  return `V2-HMAC-SHA256, Signature: ${signature}`;
}
