import "server-only";

// POST /orders/{id}/refunds, from the public OpenAPI spec (conekta/openapi, MIT).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { ConektaCredentials } from "../credentials";
import {
  CONEKTA_API_URL,
  NOT_CONFIGURED_ERROR,
  buildHeaders,
  readConektaError,
} from "./shared";

type RefundResult =
  | {
      success: true;
      refundId: string;
      amount: number;
      status: string;
    }
  | { success: false; error: string };

export type RefundOrderInput = StepInput & {
  orderId: string;
  amount: string;
  reason?: string;
  integrationId?: string;
};

type RawRefund = {
  id?: string;
  amount?: number;
  status?: string;
  object?: string;
};

async function stepHandler(
  input: RefundOrderInput,
  credentials: ConektaCredentials
): Promise<RefundResult> {
  const privateKey = credentials.CONEKTA_PRIVATE_KEY;
  if (!privateKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const orderId = input.orderId?.toString().trim();
  if (!orderId) {
    return { success: false, error: "The order id is required" };
  }
  const amount = Number(input.amount);
  if (!(Number.isFinite(amount) && amount > 0)) {
    return { success: false, error: "Refund amount must be a number greater than 0" };
  }

  const body: Record<string, unknown> = {
    amount: Math.round(amount * 100),
  };
  const reason = input.reason?.toString().trim();
  if (reason) {
    body.reason = reason;
  }

  try {
    const response = await fetch(
      `${CONEKTA_API_URL}/orders/${encodeURIComponent(orderId)}/refunds`,
      {
        method: "POST",
        headers: buildHeaders(privateKey),
        body: JSON.stringify(body),
      }
    );

    if (!response.ok) {
      return {
        success: false,
        error: await readConektaError(response, "Failed to refund the Conekta order"),
      };
    }

    const data = (await response.json()) as RawRefund;
    return {
      success: true,
      refundId: data.id ?? "",
      amount: data.amount ?? 0,
      status: data.status ?? data.object ?? "",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to refund the Conekta order: ${message}` };
  }
}

export async function refundOrderStep(
  input: RefundOrderInput
): Promise<RefundResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
refundOrderStep.maxRetries = 0;

export const _integrationType = "conekta";
