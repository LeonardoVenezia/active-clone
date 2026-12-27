import "server-only";

// Builds the Redsys redirect form: merchant parameters in base64 plus the
// HMAC_SHA256_V1 signature, as redsys-easy does (MIT, javiertury/redsys-easy).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { RedsysCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  SIGNATURE_VERSION,
  resolveUrl,
  signSha256,
  toBase64,
  toCents,
} from "./shared";

type CreatePaymentResult =
  | {
      success: true;
      url: string;
      signatureVersion: string;
      merchantParameters: string;
      signature: string;
      order: string;
      amountInCents: number;
    }
  | { success: false; error: string };

export type CreatePaymentCoreInput = {
  order: string;
  amount: string;
  currency?: string;
  description?: string;
  urlOk?: string;
  urlKo?: string;
  merchantUrl?: string;
};

export type CreatePaymentInput = StepInput &
  CreatePaymentCoreInput & {
    integrationId?: string;
  };

const HTTPS_REGEX = /^https:\/\//i;

function validate(input: CreatePaymentCoreInput): string | null {
  const order = input.order?.toString().trim();
  if (!order) {
    return "Order is required";
  }
  if (!/^[0-9A-Za-z]{4,12}$/.test(order)) {
    return "Order must be 4 to 12 characters, letters and digits only";
  }
  if (toCents(input.amount) === null) {
    return "Amount must be a number greater than 0";
  }
  for (const [label, value] of [
    ["URL OK", input.urlOk],
    ["URL KO", input.urlKo],
    ["Merchant URL", input.merchantUrl],
  ] as const) {
    const clean = value?.toString().trim();
    if (clean && !HTTPS_REGEX.test(clean)) {
      return `${label} must start with https://`;
    }
  }
  return null;
}

async function stepHandler(
  input: CreatePaymentCoreInput,
  credentials: RedsysCredentials
): Promise<CreatePaymentResult> {
  const merchantCode = credentials.REDSYS_MERCHANT_CODE;
  const terminal = credentials.REDSYS_TERMINAL;
  const secretKey = credentials.REDSYS_SECRET_KEY;

  if (!(merchantCode && terminal && secretKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const validationError = validate(input);
  if (validationError) {
    return { success: false, error: validationError };
  }

  const order = input.order.toString().trim();
  const amountInCents = toCents(input.amount);
  if (amountInCents === null) {
    return { success: false, error: "Amount must be a number greater than 0" };
  }

  const parameters: Record<string, string> = {
    DS_MERCHANT_AMOUNT: String(amountInCents),
    DS_MERCHANT_ORDER: order,
    DS_MERCHANT_MERCHANTCODE: merchantCode,
    DS_MERCHANT_TERMINAL: terminal,
    DS_MERCHANT_CURRENCY: input.currency?.toString().trim() || "978",
    DS_MERCHANT_TRANSACTIONTYPE: "0",
  };

  const description = input.description?.toString().trim();
  if (description) {
    parameters.DS_MERCHANT_PRODUCTDESCRIPTION = description.slice(0, 125);
  }
  const urlOk = input.urlOk?.toString().trim();
  if (urlOk) {
    parameters.DS_MERCHANT_URLOK = urlOk;
  }
  const urlKo = input.urlKo?.toString().trim();
  if (urlKo) {
    parameters.DS_MERCHANT_URLKO = urlKo;
  }
  const merchantUrl = input.merchantUrl?.toString().trim();
  if (merchantUrl) {
    parameters.DS_MERCHANT_MERCHANTURL = merchantUrl;
  }

  const merchantParameters = toBase64(
    new TextEncoder().encode(JSON.stringify(parameters))
  );

  const signature = await signSha256(secretKey, order, merchantParameters);

  return {
    success: true,
    url: resolveUrl(credentials.REDSYS_ENVIRONMENT),
    signatureVersion: SIGNATURE_VERSION,
    merchantParameters,
    signature,
    order,
    amountInCents,
  };
}

export async function createPaymentStep(
  input: CreatePaymentInput
): Promise<CreatePaymentResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createPaymentStep.maxRetries = 0;

export const _integrationType = "redsys";
