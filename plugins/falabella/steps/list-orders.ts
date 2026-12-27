import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  falabellaBody,
  falabellaError,
  falabellaRequest,
  hasFalabellaCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrders,
  type FalabellaOrder,
} from "../api";
import type { FalabellaCredentials } from "../credentials";

type ListOrdersResult =
  | { success: true; data: { orders: FalabellaOrder[]; count: number } }
  | { success: false; error: { message: string } };

export type ListOrdersInput = StepInput & { integrationId?: string };

async function stepHandler(
  credentials: FalabellaCredentials
): Promise<ListOrdersResult> {
  if (!hasFalabellaCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  try {
    // Sin filtros, Falabella devuelve las ultimas 100 ordenes.
    const raw = await falabellaRequest(credentials, "GetOrders");
    const error = falabellaError(raw);
    if (error) {
      return { success: false, error: { message: error } };
    }
    const orders = parseOrders(falabellaBody(raw));
    return { success: true, data: { orders, count: orders.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar las ordenes: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listOrdersStep(
  input: ListOrdersInput
): Promise<ListOrdersResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as FalabellaCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(credentials));
}
listOrdersStep.maxRetries = 0;

export const _integrationType = "falabella";
