import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { ConektaCredentials } from "../credentials";
import {
  CONEKTA_API_URL,
  NOT_CONFIGURED_ERROR,
  type OrderResult,
  buildHeaders,
  parseOrder,
  readConektaError,
} from "./shared";

type GetOrderResult =
  | ({ success: true } & OrderResult)
  | { success: false; error: string };

export type GetOrderInput = StepInput & {
  orderId: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetOrderInput,
  credentials: ConektaCredentials
): Promise<GetOrderResult> {
  const privateKey = credentials.CONEKTA_PRIVATE_KEY;
  if (!privateKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const orderId = input.orderId?.toString().trim();
  if (!orderId) {
    return { success: false, error: "The order id is required" };
  }

  try {
    const response = await fetch(
      `${CONEKTA_API_URL}/orders/${encodeURIComponent(orderId)}`,
      { method: "GET", headers: buildHeaders(privateKey) }
    );

    if (!response.ok) {
      return {
        success: false,
        error: await readConektaError(response, "Failed to read the Conekta order"),
      };
    }

    return { success: true, ...parseOrder(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to read the Conekta order: ${message}` };
  }
}

export async function getOrderStep(
  input: GetOrderInput
): Promise<GetOrderResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderStep.maxRetries = 0;

export const _integrationType = "conekta";
