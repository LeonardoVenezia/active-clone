import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MercadoPagoCredentials } from "../credentials";
import {
  MERCADOPAGO_API_URL,
  NOT_CONFIGURED_ERROR,
  readMercadoPagoError,
} from "./shared";

type Result =
  | { success: true; id: string; status: string }
  | { success: false; error: string };

export type CancelSubscriptionInput = StepInput & {
  subscriptionId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: CancelSubscriptionInput,
  credentials: MercadoPagoCredentials
): Promise<Result> {
  const accessToken = credentials.MERCADOPAGO_ACCESS_TOKEN;
  if (!accessToken) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const subscriptionId = (input.subscriptionId ?? "").trim();
  if (!subscriptionId) {
    return { success: false, error: "Falta el id de la suscripcion" };
  }
  try {
    const response = await fetch(
      `${MERCADOPAGO_API_URL}/preapproval/${encodeURIComponent(subscriptionId)}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "cancelled" }),
      }
    );
    if (!response.ok) {
      return { success: false, error: await readMercadoPagoError(response, "cancelar la suscripcion") };
    }
    const data = (await response.json()) as { id?: string; status?: string };
    return { success: true, id: String(data.id ?? subscriptionId), status: String(data.status ?? "") };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo cancelar la suscripcion: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function cancelSubscriptionStep(
  input: CancelSubscriptionInput
): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MercadoPagoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
cancelSubscriptionStep.maxRetries = 0;

export const _integrationType = "mercadopago";
