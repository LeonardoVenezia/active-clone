import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasAmazonCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrder,
  spRequest,
  type AmazonOrder,
} from "../api";
import type { AmazonCredentials } from "../credentials";

type GetOrderResult =
  | { success: true; data: AmazonOrder }
  | { success: false; error: { message: string } };

export type GetOrderInput = StepInput & {
  orderId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetOrderInput,
  credentials: AmazonCredentials
): Promise<GetOrderResult> {
  if (!hasAmazonCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const orderId = (input.orderId ?? "").trim();
  if (!orderId) {
    return {
      success: false,
      error: { message: "Falta el id del pedido (AmazonOrderId), por ejemplo 123-4567890-1234567" },
    };
  }
  try {
    const raw = await spRequest(
      credentials,
      `/orders/v0/orders/${encodeURIComponent(orderId)}`
    );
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
    ? ((await fetchCredentials(input.integrationId)) as AmazonCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderStep.maxRetries = 0;

export const _integrationType = "amazon";
