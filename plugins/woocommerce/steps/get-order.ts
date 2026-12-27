import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasWooCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrder,
  wooRequest,
} from "../api";
import type { WoocommerceCredentials } from "../credentials";

type GetOrderResult =
  | {
      success: true;
      data: ReturnType<typeof parseOrder>;
    }
  | { success: false; error: { message: string } };

export type GetOrderCoreInput = { orderId: string };
export type GetOrderInput = StepInput &
  GetOrderCoreInput & { integrationId?: string };

async function stepHandler(
  input: GetOrderCoreInput,
  credentials: WoocommerceCredentials
): Promise<GetOrderResult> {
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
  try {
    const raw = await wooRequest(credentials, "GET", `/orders/${orderId}`);
    return { success: true, data: parseOrder(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer el pedido: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getOrderStep(
  input: GetOrderInput
): Promise<GetOrderResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as WoocommerceCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderStep.maxRetries = 0;

export const _integrationType = "woocommerce";
