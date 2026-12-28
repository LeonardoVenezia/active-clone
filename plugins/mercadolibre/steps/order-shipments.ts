import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { mlFetch } from "../api";
import type { MercadoLibreCredentials } from "../credentials";

type Result =
  | { success: true; shipmentIds: string[]; count: number }
  | { success: false; error: string };

export type OrderShipmentsInput = StepInput & {
  orderId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: OrderShipmentsInput,
  credentials: MercadoLibreCredentials
): Promise<Result> {
  const orderId = (input.orderId ?? "").toString().trim();
  if (!orderId) {
    return { success: false, error: "Falta el id de la venta (order id)" };
  }
  const result = await mlFetch(
    input.integrationId,
    credentials,
    `/shipments/orders/${encodeURIComponent(orderId)}`
  );
  if (!result.ok) {
    return { success: false, error: result.error };
  }
  // La respuesta es { shipment_ids: [...] } o una lista segun el caso.
  const raw = result.data as { shipment_ids?: unknown[] } | unknown[] | null;
  const list = Array.isArray(raw) ? raw : (raw?.shipment_ids ?? []);
  const shipmentIds = list
    .map((id) => (typeof id === "number" ? String(id) : String(id ?? "")))
    .filter(Boolean);
  return { success: true, shipmentIds, count: shipmentIds.length };
}

export async function orderShipmentsStep(
  input: OrderShipmentsInput
): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MercadoLibreCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
orderShipmentsStep.maxRetries = 0;

export const _integrationType = "mercadolibre";
