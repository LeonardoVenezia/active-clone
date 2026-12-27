import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasWooCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrder,
  wooRequest,
  type WooOrder,
} from "../api";
import type { WoocommerceCredentials } from "../credentials";

type ListOrdersResult =
  | { success: true; data: { orders: WooOrder[]; count: number } }
  | { success: false; error: { message: string } };

export type ListOrdersCoreInput = {
  status?: string;
  search?: string;
  perPage?: string;
};
export type ListOrdersInput = StepInput &
  ListOrdersCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListOrdersCoreInput,
  credentials: WoocommerceCredentials
): Promise<ListOrdersResult> {
  if (!hasWooCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const perPage = Math.min(Math.max(Number(input.perPage) || 10, 1), 100);
  try {
    const raw = await wooRequest(credentials, "GET", "/orders", {
      query: { status: input.status ?? "any", search: input.search ?? "", per_page: perPage },
    });
    const orders = (Array.isArray(raw) ? raw : []).map(parseOrder);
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
    ? ((await fetchCredentials(input.integrationId)) as WoocommerceCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listOrdersStep.maxRetries = 0;

export const _integrationType = "woocommerce";
