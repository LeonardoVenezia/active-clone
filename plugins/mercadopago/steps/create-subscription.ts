import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MercadoPagoCredentials } from "../credentials";
import {
  MERCADOPAGO_API_URL,
  NOT_CONFIGURED_ERROR,
  readMercadoPagoError,
} from "./shared";
import { buildSubscription, type CreateSubscriptionCoreInput as CoreInput } from "../subscriptions";

type Result =
  | { success: true; id: string; status: string; initPoint: string; externalReference: string }
  | { success: false; error: string };

export type CreateSubscriptionCoreInput = {
  reason?: string;
  amount?: string;
  currency?: string;
  frequency?: string;
  frequencyType?: string;
  payerEmail?: string;
  externalReference?: string;
  backUrl?: string;
  planId?: string;
};

export type CreateSubscriptionInput = StepInput &
  CoreInput & { integrationId?: string };

async function stepHandler(
  input: CoreInput,
  credentials: MercadoPagoCredentials
): Promise<Result> {
  const accessToken = credentials.MERCADOPAGO_ACCESS_TOKEN;
  if (!accessToken) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const built = buildSubscription(input);
  if ("error" in built) {
    return { success: false, error: built.error };
  }
  try {
    const response = await fetch(`${MERCADOPAGO_API_URL}/preapproval`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(built.body),
    });
    if (!response.ok) {
      return { success: false, error: await readMercadoPagoError(response, "crear la suscripcion") };
    }
    const data = (await response.json()) as {
      id?: string;
      status?: string;
      init_point?: string;
      external_reference?: string;
    };
    return {
      success: true,
      id: String(data.id ?? ""),
      status: String(data.status ?? ""),
      initPoint: String(data.init_point ?? ""),
      externalReference: String(data.external_reference ?? ""),
    };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo crear la suscripcion: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function createSubscriptionStep(
  input: CreateSubscriptionInput
): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MercadoPagoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createSubscriptionStep.maxRetries = 0;

export const _integrationType = "mercadopago";
