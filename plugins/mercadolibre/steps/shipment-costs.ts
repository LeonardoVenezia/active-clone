import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { mlFetch } from "../api";
import type { MercadoLibreCredentials } from "../credentials";

type Result =
  | {
      success: true;
      grossAmount: number;
      sellerCost: number;
      receiverCost: number;
      currency: string;
    }
  | { success: false; error: string };

export type ShipmentCostsInput = StepInput & {
  shipmentId?: string;
  integrationId?: string;
};

type MlCosts = {
  gross_amount?: number;
  currency_id?: string;
  senders?: { cost?: number }[];
  receiver?: { cost?: number };
};

async function stepHandler(
  input: ShipmentCostsInput,
  credentials: MercadoLibreCredentials
): Promise<Result> {
  const shipmentId = (input.shipmentId ?? "").toString().trim();
  if (!shipmentId) {
    return { success: false, error: "Falta el id del envio (shipment id)" };
  }
  const result = await mlFetch(
    input.integrationId,
    credentials,
    `/shipments/${encodeURIComponent(shipmentId)}/costs`
  );
  if (!result.ok) {
    return { success: false, error: result.error };
  }
  const costs = (result.data ?? {}) as MlCosts;
  const senders = Array.isArray(costs.senders) ? costs.senders : [];
  const sellerCost = senders.reduce((total, entry) => total + Number(entry?.cost ?? 0), 0);
  return {
    success: true,
    grossAmount: Number(costs.gross_amount ?? 0),
    sellerCost,
    receiverCost: Number(costs.receiver?.cost ?? 0),
    currency: costs.currency_id ?? "",
  };
}

export async function shipmentCostsStep(
  input: ShipmentCostsInput
): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MercadoLibreCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
shipmentCostsStep.maxRetries = 0;

export const _integrationType = "mercadolibre";
