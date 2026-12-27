import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { WompiCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  type TransactionResult,
  buildHeaders,
  parseTransaction,
  readWompiError,
  resolveBaseUrl,
} from "./shared";

type GetTransactionResult =
  | ({ success: true } & TransactionResult)
  | { success: false; error: string };

export type GetTransactionInput = StepInput & {
  transactionId: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetTransactionInput,
  credentials: WompiCredentials
): Promise<GetTransactionResult> {
  const publicKey = credentials.WOMPI_PUBLIC_KEY;
  if (!publicKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const transactionId = input.transactionId?.toString().trim();
  if (!transactionId) {
    return { success: false, error: "The transaction id is required" };
  }

  try {
    const response = await fetch(
      `${resolveBaseUrl(credentials.WOMPI_ENVIRONMENT)}/transactions/${encodeURIComponent(transactionId)}`,
      { method: "GET", headers: buildHeaders(publicKey) }
    );

    if (!response.ok) {
      return {
        success: false,
        error: await readWompiError(response, "Failed to read the Wompi transaction"),
      };
    }

    return { success: true, ...parseTransaction(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to read the Wompi transaction: ${message}` };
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

export const _integrationType = "wompi";
