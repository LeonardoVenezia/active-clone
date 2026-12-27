import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasPaypalCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrder,
  paypalRequest,
  type PaypalOrder,
} from "../api";
import type { PaypalCredentials } from "../credentials";

type GetOrderResult =
  | { success: true; data: PaypalOrder }
  | { success: false; error: { message: string } };

export type GetOrderInput = StepInput & {
  orderId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetOrderInput,
  credentials: PaypalCredentials
): Promise<GetOrderResult> {
  if (!hasPaypalCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const orderId = (input.orderId ?? "").trim();
  if (!orderId) {
    return { success: false, error: { message: "Falta el id de la orden de PayPal" } };
  }
  try {
    const raw = await paypalRequest(
      credentials,
      `/v2/checkout/orders/${encodeURIComponent(orderId)}`
    );
    return { success: true, data: parseOrder(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer la orden: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getOrderStep(
  input: GetOrderInput
): Promise<GetOrderResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as PaypalCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderStep.maxRetries = 0;

export const _integrationType = "paypal";
