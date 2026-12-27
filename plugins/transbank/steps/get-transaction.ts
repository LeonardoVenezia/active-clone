import "server-only";

// Webpay Plus status: GET /transactions/{token}, from the official Node SDK
// (TransbankDevelopers/transbank-sdk-nodejs, BSD-3-Clause).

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
import { type TransactionStatus, parseStatus } from "./status";

type GetTransactionResult =
  | ({ success: true } & TransactionStatus)
  | { success: false; error: string };

export type GetTransactionInput = StepInput & {
  token: string;
  integrationId?: string;
};

async function stepHandler(
  token: string,
  credentials: TransbankCredentials
): Promise<GetTransactionResult> {
  const commerceCode = credentials.TRANSBANK_COMMERCE_CODE;
  const apiKey = credentials.TRANSBANK_API_KEY;

  if (!(commerceCode && apiKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const cleanToken = token?.toString().trim();
  if (!cleanToken) {
    return { success: false, error: "Transaction token is required" };
  }

  const host = resolveHost(credentials.TRANSBANK_ENVIRONMENT);

  try {
    const response = await fetch(
      `${host}${WEBPAY_ENDPOINT}/transactions/${encodeURIComponent(cleanToken)}`,
      { method: "GET", headers: buildHeaders(commerceCode, apiKey) }
    );

    if (!response.ok) {
      return {
        success: false,
        error: await readTransbankError(response, "Failed to read the Webpay transaction"),
      };
    }

    return { success: true, ...parseStatus(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to read the Webpay transaction: ${message}` };
  }
}

export async function getTransactionStep(
  input: GetTransactionInput
): Promise<GetTransactionResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input.token, credentials));
}
getTransactionStep.maxRetries = 0;

export const _integrationType = "transbank";
