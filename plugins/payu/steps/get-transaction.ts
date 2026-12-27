import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { PayuCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  type PayuTransactionResult,
  parseTransaction,
  readPayuError,
  resolveApiUrl,
} from "./shared";

type GetTransactionResult =
  | ({ success: true } & PayuTransactionResult)
  | { success: false; error: string };

export type GetTransactionInput = StepInput & {
  transactionId: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetTransactionInput,
  credentials: PayuCredentials
): Promise<GetTransactionResult> {
  const apiKey = credentials.PAYU_API_KEY;
  const apiLogin = credentials.PAYU_API_LOGIN;
  if (!(apiKey && apiLogin)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const transactionId = input.transactionId?.toString().trim();
  if (!transactionId) {
    return { success: false, error: "The transaction id is required" };
  }

  try {
    const response = await fetch(resolveApiUrl(credentials.PAYU_ENVIRONMENT), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        language: "es",
        command: "TRANSACTION_RESPONSE_DETAIL",
        merchant: { apiKey, apiLogin },
        details: { transactionId },
        test: credentials.PAYU_ENVIRONMENT !== "production",
      }),
    });

    if (!response.ok) {
      return {
        success: false,
        error: await readPayuError(response, "Failed to read the PayU transaction"),
      };
    }

    return { success: true, ...parseTransaction(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to read the PayU transaction: ${message}` };
  }
}

export async function getTransactionStep(
  input: GetTransactionInput
): Promise<GetTransactionResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getTransactionStep.maxRetries = 0;

export const _integrationType = "payu";
