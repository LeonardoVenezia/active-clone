import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasWooCredentials,
  NOT_CONFIGURED_ERROR,
  ORDER_STATUSES,
  parseOrder,
  wooRequest,
} from "../api";
import type { WoocommerceCredentials } from "../credentials";

type UpdateOrderStatusResult =
  | { success: true; data: { id: number; number: string; status: string } }
  | { success: false; error: { message: string } };

export type UpdateOrderStatusCoreInput = { orderId: string; status: string };
export type UpdateOrderStatusInput = StepInput &
  UpdateOrderStatusCoreInput & { integrationId?: string };

async function stepHandler(
  input: UpdateOrderStatusCoreInput,
  credentials: WoocommerceCredentials
): Promise<UpdateOrderStatusResult> {
  if (!hasWooCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const orderId = Number(input.orderId);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return {
      success: false,
      error: { message: "El ID del pedido tiene que ser un numero" },
    };
  }
  const status = (input.status ?? "").trim();
  if (!ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])) {
    return {
      success: false,
      error: {
        message: `Estado invalido. Los que acepta WooCommerce son: ${ORDER_STATUSES.join(", ")}`,
      },
    };
  }
  try {
    const raw = await wooRequest(credentials, "PUT", `/orders/${orderId}`, {
      body: { status },
    });
    const order = parseOrder(raw);
    return {
      success: true,
      data: { id: order.id, number: order.number, status: order.status },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo cambiar el estado: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function updateOrderStatusStep(
  input: UpdateOrderStatusInput
): Promise<UpdateOrderStatusResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as WoocommerceCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateOrderStatusStep.maxRetries = 0;

export const _integrationType = "woocommerce";
