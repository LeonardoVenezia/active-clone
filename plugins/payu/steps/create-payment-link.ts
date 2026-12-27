import "server-only";

// WebCheckout: builds the signed form PayU expects. The card data never passes
// through the workflow: the buyer types it on the PayU gateway.
import { fetchCredentials } from "@/lib/credential-fetcher";
import { md5Hex } from "@/lib/steps/legacy-crypto";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { PayuCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  resolveCheckoutUrl,
  signatureSource,
} from "./shared";

type CreatePaymentLinkResult =
  | {
      success: true;
      url: string;
      params: Record<string, string>;
      signature: string;
    }
  | { success: false; error: string };

export type CreatePaymentLinkInput = StepInput & {
  referenceCode: string;
  description: string;
  amount: string;
  currency?: string;
  buyerEmail?: string;
  responseUrl?: string;
  confirmationUrl?: string;
  integrationId?: string;
};

async function stepHandler(
  input: CreatePaymentLinkInput,
  credentials: PayuCredentials
): Promise<CreatePaymentLinkResult> {
  const apiKey = credentials.PAYU_API_KEY;
  const merchantId = credentials.PAYU_MERCHANT_ID;
  const accountId = credentials.PAYU_ACCOUNT_ID;

  if (!(apiKey && merchantId && accountId)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const referenceCode = input.referenceCode?.toString().trim();
  if (!referenceCode) {
    return { success: false, error: "Reference code is required" };
  }
  const amount = Number(input.amount);
  if (!(Number.isFinite(amount) && amount > 0)) {
    return { success: false, error: "Amount must be a number greater than 0" };
  }

  const currency = input.currency?.toString().trim() || "COP";
  const amountText = amount.toFixed(2);
  const isProduction = credentials.PAYU_ENVIRONMENT === "production";

  const signature = md5Hex(
    signatureSource(apiKey, merchantId, referenceCode, amountText, currency)
  );

  const params: Record<string, string> = {
    merchantId,
    accountId,
    description: input.description?.toString().trim() ?? "",
    referenceCode,
    amount: amountText,
    currency,
    signature,
    test: isProduction ? "0" : "1",
  };

  const buyerEmail = input.buyerEmail?.toString().trim();
  if (buyerEmail) {
    params.buyerEmail = buyerEmail;
  }
  const responseUrl = input.responseUrl?.toString().trim();
  if (responseUrl) {
    params.responseUrl = responseUrl;
  }
  const confirmationUrl = input.confirmationUrl?.toString().trim();
  if (confirmationUrl) {
    params.confirmationUrl = confirmationUrl;
  }

  return {
    success: true,
    url: resolveCheckoutUrl(credentials.PAYU_ENVIRONMENT),
    params,
    signature,
  };
}

export async function createPaymentLinkStep(
  input: CreatePaymentLinkInput
): Promise<CreatePaymentLinkResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createPaymentLinkStep.maxRetries = 0;

export const _integrationType = "payu";
