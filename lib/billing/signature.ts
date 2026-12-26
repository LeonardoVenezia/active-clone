import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paddle firma cada webhook con `Paddle-Signature: ts=<unix>;h1=<hex>`, donde
 * h1 es el HMAC-SHA256 de "<ts>:<cuerpo crudo>" con la clave secreta del
 * destino. Sin dependencias a proposito: se puede probar con node solo.
 */
export type SignatureCheck = {
  header: string | null;
  rawBody: string;
  secret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
};

export function parseSignatureHeader(header: string) {
  const parts: Record<string, string> = {};
  for (const piece of header.split(";")) {
    const index = piece.indexOf("=");
    if (index <= 0) {
      continue;
    }
    parts[piece.slice(0, index).trim()] = piece.slice(index + 1).trim();
  }
  return { ts: parts.ts, h1: parts.h1 };
}

export function computeSignature(ts: string, rawBody: string, secret: string) {
  return createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest("hex");
}

export function verifyPaddleSignature({
  header,
  rawBody,
  secret,
  toleranceSeconds = 5,
  nowSeconds = Math.floor(Date.now() / 1000),
}: SignatureCheck): boolean {
  if (!(header && secret)) {
    return false;
  }
  const { ts, h1 } = parseSignatureHeader(header);
  if (!(ts && h1)) {
    return false;
  }
  const timestamp = Number(ts);
  if (!Number.isFinite(timestamp)) {
    return false;
  }
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return false;
  }
  const expected = computeSignature(ts, rawBody, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(h1, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
