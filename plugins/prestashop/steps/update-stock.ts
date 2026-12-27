import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasPrestashopCredentials, NOT_CONFIGURED_ERROR, prestashopRequest } from "../api";
import type { PrestashopCredentials } from "../credentials";

type StockAvailable = { id?: number | string; quantity?: number | string };

type Result = { success: true; stockAvailableId: number; quantity: number } | { success: false; error: string };

export type UpdateStockInput = StepInput & { stockAvailableId: string; quantity: string; integrationId?: string };

async function stepHandler(input: UpdateStockInput, credentials: PrestashopCredentials): Promise<Result> {
  if (!hasPrestashopCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const id = Number(input.stockAvailableId);
  const quantity = Number(input.quantity);
  if (!(Number.isFinite(id) && id > 0)) return { success: false, error: "Stock available ID must be a number" };
  if (!(Number.isFinite(quantity) && quantity >= 0)) return { success: false, error: "Quantity must be zero or more" };
  try {
    const data = (await prestashopRequest(credentials, "PUT", `/stock_availables/${id}`, undefined, {
      stock_available: { id, quantity },
    })) as { stock_available?: StockAvailable } & StockAvailable;
    const updated = (data.stock_available ?? data) as StockAvailable;
    return { success: true, stockAvailableId: Number(updated.id ?? id), quantity: Number(updated.quantity ?? quantity) };
  } catch (error) {
    return { success: false, error: `Failed to update the stock: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function updateStockStep(input: UpdateStockInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateStockStep.maxRetries = 0;

export const _integrationType = "prestashop";
