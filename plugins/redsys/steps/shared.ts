import "server-only";

export {
  REDSYS_URLS,
  SIGNATURE_VERSION,
  type RedsysEnvironment,
  decodeMerchantParameters,
  encryptOrder,
  resolveEnvironment,
  resolveUrl,
  signSha256,
  signaturesMatch,
  toBase64,
  toCents,
} from "./crypto";

export const NOT_CONFIGURED_ERROR =
  "Redsys is not configured. Add the merchant code (FUC), the terminal and the secret key in the integration settings.";
