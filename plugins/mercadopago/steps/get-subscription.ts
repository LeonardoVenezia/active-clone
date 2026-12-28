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
  | {
      success: true;
      id: string;
      status: string;
      reason: string;
      amount: number;
      currency: string;
      nextPaymentDate: string;
      payerEmail: string;
    }
  | { success: false; error: string };

export type GetSubscriptionInput = StepInput & {
  subscriptionId?: string;
  integrationId?: string;
};

type MlSubscription = {
  id?: string;
  status?: string;
  reason?: string;
  payer_email?: string;
  auto_recurring?: {
    transaction_amount?: number;
    currency_id?: string;
    end_date?: string;
    next_payment_date?: string;
  };
};

async function stepHandler(
  input: GetSubscriptionInput,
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
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!response.ok) {
      return { success: false, error: await readMercadoPagoError(response, "leer la suscripcion") };
    }
    const data = (await response.json()) as MlSubscription;
    const recurring = data.auto_recurring ?? {};
    return {
      success: true,
      id: String(data.id ?? ""),
      status: String(data.status ?? ""),
      reason: String(data.reason ?? ""),
      amount: Number(recurring.transaction_amount ?? 0),
      currency: String(recurring.currency_id ?? ""),
      nextPaymentDate: String(recurring.next_payment_date ?? recurring.end_date ?? ""),
      payerEmail: String(data.payer_email ?? ""),
    };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo leer la suscripcion: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function getSubscriptionStep(
  input: GetSubscriptionInput
): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MercadoPagoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getSubscriptionStep.maxRetries = 0;

export const _integrationType = "mercadopago";
