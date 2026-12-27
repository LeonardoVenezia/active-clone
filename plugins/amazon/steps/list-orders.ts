import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildOrdersQuery,
  hasAmazonCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrders,
  spRequest,
  type AmazonOrder,
  type OrdersQueryInput,
} from "../api";
import type { AmazonCredentials } from "../credentials";

type ListOrdersResult =
  | { success: true; data: { orders: AmazonOrder[]; count: number } }
  | { success: false; error: { message: string } };

export type ListOrdersInput = StepInput &
  OrdersQueryInput & { integrationId?: string };

async function stepHandler(
  input: OrdersQueryInput,
  credentials: AmazonCredentials
): Promise<ListOrdersResult> {
  if (!hasAmazonCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const built = buildOrdersQuery(input);
  if ("error" in built) {
    return { success: false, error: { message: built.error } };
  }
  try {
    const raw = await spRequest(credentials, "/orders/v0/orders", built.query);
    const orders = parseOrders(raw);
    return { success: true, data: { orders, count: orders.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los pedidos: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listOrdersStep(
  input: ListOrdersInput
): Promise<ListOrdersResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as AmazonCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listOrdersStep.maxRetries = 0;

export const _integrationType = "amazon";
