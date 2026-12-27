import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  falabellaBody,
  falabellaError,
  falabellaRequest,
  hasFalabellaCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrderItems,
  type FalabellaOrderItem,
} from "../api";
import type { FalabellaCredentials } from "../credentials";

type GetOrderItemsResult =
  | { success: true; data: { items: FalabellaOrderItem[]; count: number } }
  | { success: false; error: { message: string } };

export type GetOrderItemsCoreInput = { orderId: string };
export type GetOrderItemsInput = StepInput &
  GetOrderItemsCoreInput & { integrationId?: string };

async function stepHandler(
  input: GetOrderItemsCoreInput,
  credentials: FalabellaCredentials
): Promise<GetOrderItemsResult> {
  if (!hasFalabellaCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const orderId = (input.orderId ?? "").trim();
  if (!orderId) {
    return { success: false, error: { message: "Falta el OrderId" } };
  }
  try {
    const raw = await falabellaRequest(credentials, "GetOrderItems", { OrderId: orderId });
    const error = falabellaError(raw);
    if (error) {
      return { success: false, error: { message: error } };
    }
    const items = parseOrderItems(falabellaBody(raw));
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
    ? ((await fetchCredentials(input.integrationId)) as FalabellaCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderItemsStep.maxRetries = 0;

export const _integrationType = "falabella";
