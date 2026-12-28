import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { mlFetch } from "../api";
import type { MercadoLibreCredentials } from "../credentials";

type Result =
  | {
      success: true;
      inventoryId: string;
      total: number;
      available: number;
      notAvailable: number;
      notAvailableDetail: { status: string; quantity: number }[];
    }
  | { success: false; error: string };

export type FullStockInput = StepInput & {
  itemId?: string;
  integrationId?: string;
};

type MlItem = { inventory_id?: string | null };

type MlFullStock = {
  inventory_id?: string;
  total?: number;
  available_quantity?: number;
  not_available_quantity?: number;
  not_available_detail?: { status?: string; quantity?: number }[];
};

async function stepHandler(
  input: FullStockInput,
  credentials: MercadoLibreCredentials
): Promise<Result> {
  const itemId = (input.itemId ?? "").toString().trim();
  if (!itemId) {
    return { success: false, error: "Falta el id del item (por ejemplo MLA123456789)" };
  }
  // Primero el inventory_id: un item que no esta en Full no lo tiene.
  const itemResult = await mlFetch(
    input.integrationId,
    credentials,
    `/items/${encodeURIComponent(itemId)}`
  );
  if (!itemResult.ok) {
    return { success: false, error: itemResult.error };
  }
  const inventoryId = ((itemResult.data ?? {}) as MlItem).inventory_id ?? "";
  if (!inventoryId) {
    return {
      success: false,
      error: `El item ${itemId} no esta en Full: no tiene inventory_id. El stock de Full solo existe para items con Envios Full.`,
    };
  }
  const stockResult = await mlFetch(
    input.integrationId,
    credentials,
    `/inventories/${encodeURIComponent(inventoryId)}/stock/fulfillment`
  );
  if (!stockResult.ok) {
    return { success: false, error: stockResult.error };
  }
  const stock = (stockResult.data ?? {}) as MlFullStock;
  const detail = Array.isArray(stock.not_available_detail)
    ? stock.not_available_detail.map((entry) => ({
        status: String(entry?.status ?? ""),
        quantity: Number(entry?.quantity ?? 0),
      }))
    : [];
  return {
    success: true,
    inventoryId: String(stock.inventory_id ?? inventoryId),
    total: Number(stock.total ?? 0),
    available: Number(stock.available_quantity ?? 0),
    notAvailable: Number(stock.not_available_quantity ?? 0),
    notAvailableDetail: detail,
  };
}

export async function fullStockStep(input: FullStockInput): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MercadoLibreCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
fullStockStep.maxRetries = 0;

export const _integrationType = "mercadolibre";
