import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildOrder,
  hasPaypalCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrder,
  paypalRequest,
  type PaypalOrder,
} from "../api";
import type { PaypalCredentials } from "../credentials";

type CreateOrderResult =
  | { success: true; data: PaypalOrder }
  | { success: false; error: { message: string } };

export type CreateOrderInput = StepInput & {
  amount?: string;
  currency?: string;
  description?: string;
  reference?: string;
  integrationId?: string;
};

async function stepHandler(
  input: CreateOrderInput,
  credentials: PaypalCredentials
): Promise<CreateOrderResult> {
  if (!hasPaypalCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const built = buildOrder(input);
  if ("error" in built) {
    return { success: false, error: { message: built.error } };
  }
  try {
    const raw = await paypalRequest(credentials, "/v2/checkout/orders", {
      method: "POST",
      body: built.body,
    });
    return { success: true, data: parseOrder(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear la orden: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createOrderStep(
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as PaypalCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createOrderStep.maxRetries = 0;

export const _integrationType = "paypal";
