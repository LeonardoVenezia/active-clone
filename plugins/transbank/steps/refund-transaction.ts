import "server-only";

// Webpay Plus refund: POST /transactions/{token}/refunds, from the official
// Node SDK (TransbankDevelopers/transbank-sdk-nodejs, BSD-3-Clause).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { TransbankCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  WEBPAY_ENDPOINT,
  buildHeaders,
  readTransbankError,
  resolveHost,
} from "./shared";

type RefundResult =
  | {
      success: true;
      type: string;
      authorizationCode: string;
      authorizationDate: string;
      nullifiedAmount: number;
      balance: number;
      responseCode: number;
    }
  | { success: false; error: string };

export type RefundTransactionInput = StepInput & {
  token: string;
  amount: string;
  integrationId?: string;
};

type RawRefund = {
  type?: string;
  authorization_code?: string;
  authorization_date?: string;
  nullified_amount?: number;
  balance?: number;
  response_code?: number;
};

async function stepHandler(
  input: RefundTransactionInput,
  credentials: TransbankCredentials
): Promise<RefundResult> {
  const commerceCode = credentials.TRANSBANK_COMMERCE_CODE;
  const apiKey = credentials.TRANSBANK_API_KEY;

  if (!(commerceCode && apiKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const cleanToken = input.token?.toString().trim();
  if (!cleanToken) {
    return { success: false, error: "Transaction token is required" };
  }
  const amount = Number(input.amount);
  if (!(Number.isFinite(amount) && amount > 0)) {
    return { success: false, error: "Refund amount must be a number greater than 0" };
  }

  const host = resolveHost(credentials.TRANSBANK_ENVIRONMENT);

  try {
    const response = await fetch(
      `${host}${WEBPAY_ENDPOINT}/transactions/${encodeURIComponent(cleanToken)}/refunds`,
      {
        method: "POST",
        headers: buildHeaders(commerceCode, apiKey),
        body: JSON.stringify({ amount: Math.round(amount) }),
      }
    );

    if (!response.ok) {
      return {
        success: false,
        error: await readTransbankError(response, "Failed to refund the Webpay transaction"),
      };
    }

    const data = (await response.json()) as RawRefund;
    return {
      success: true,
      type: data.type ?? "",
      authorizationCode: data.authorization_code ?? "",
      authorizationDate: data.authorization_date ?? "",
      nullifiedAmount: data.nullified_amount ?? 0,
      balance: data.balance ?? 0,
      responseCode: data.response_code ?? -1,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to refund the Webpay transaction: ${message}` };
  }
}

export async function refundTransactionStep(
  input: RefundTransactionInput
): Promise<RefundResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
refundTransactionStep.maxRetries = 0;

export const _integrationType = "transbank";
