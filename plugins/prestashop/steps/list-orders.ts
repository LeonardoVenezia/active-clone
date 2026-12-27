import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasPrestashopCredentials, NOT_CONFIGURED_ERROR, prestashopRequest, unwrapCollection } from "../api";
import type { PrestashopCredentials } from "../credentials";

type Order = { id?: number | string; reference?: string; current_state?: number | string; total_paid?: number | string; date_add?: string };

type Result =
  | { success: true; count: number; orders: { id: number; reference: string; state: number; totalPaid: string; dateAdd: string }[] }
  | { success: false; error: string };

export type ListOrdersInput = StepInput & { limit?: string; offset?: string; integrationId?: string };

async function stepHandler(input: ListOrdersInput, credentials: PrestashopCredentials): Promise<Result> {
  if (!hasPrestashopCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  try {
    const data = await prestashopRequest(credentials, "GET", "/orders", {
      limit: Number(input.limit) || 25,
      offset: Number(input.offset) || 0,
    });
    const orders = unwrapCollection<Order>(data, "orders");
    return {
      success: true,
      count: orders.length,
      orders: orders.map((order) => ({
        id: Number(order.id ?? 0),
        reference: order.reference ?? "",
        state: Number(order.current_state ?? 0),
        totalPaid: order.total_paid === undefined ? "" : String(order.total_paid),
        dateAdd: order.date_add ?? "",
      })),
    };
  } catch (error) {
    return { success: false, error: `Failed to list orders: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function listOrdersStep(input: ListOrdersInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listOrdersStep.maxRetries = 0;

export const _integrationType = "prestashop";
