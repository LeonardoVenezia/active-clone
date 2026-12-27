import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasAmazonCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrderItems,
  spRequest,
  type AmazonOrderItem,
} from "../api";
import type { AmazonCredentials } from "../credentials";

type GetOrderItemsResult =
  | { success: true; data: { items: AmazonOrderItem[]; count: number } }
  | { success: false; error: { message: string } };

export type GetOrderItemsInput = StepInput & {
  orderId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetOrderItemsInput,
  credentials: AmazonCredentials
): Promise<GetOrderItemsResult> {
  if (!hasAmazonCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const orderId = (input.orderId ?? "").trim();
  if (!orderId) {
    return {
      success: false,
      error: { message: "Falta el id del pedido (AmazonOrderId)" },
    };
  }
  try {
    const raw = await spRequest(
      credentials,
      `/orders/v0/orders/${encodeURIComponent(orderId)}/orderItems`
    );
    const items = parseOrderItems(raw);
    return { success: true, data: { items, count: items.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron leer los items: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getOrderItemsStep(
  input: GetOrderItemsInput
): Promise<GetOrderItemsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as AmazonCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderItemsStep.maxRetries = 0;

export const _integrationType = "amazon";
