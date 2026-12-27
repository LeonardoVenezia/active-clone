import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  falabellaError,
  falabellaRequest,
  hasFalabellaCredentials,
  NOT_CONFIGURED_ERROR,
} from "../api";
import type { FalabellaCredentials } from "../credentials";

type UpdateStockResult =
  | { success: true; data: { sku: string; quantity: number } }
  | { success: false; error: { message: string } };

export type UpdateStockCoreInput = {
  sellerSku: string;
  quantity: string;
  warehouseId?: string;
};
export type UpdateStockInput = StepInput &
  UpdateStockCoreInput & { integrationId?: string };

async function stepHandler(
  input: UpdateStockCoreInput,
  credentials: FalabellaCredentials
): Promise<UpdateStockResult> {
  if (!hasFalabellaCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const sku = (input.sellerSku ?? "").trim();
  if (!sku) {
    return { success: false, error: { message: "Falta el SellerSku" } };
  }
  const quantity = Number(input.quantity);
  if (!Number.isInteger(quantity) || quantity < 0) {
    return {
      success: false,
      error: { message: "El stock tiene que ser un entero igual o mayor a 0" },
    };
  }
  const warehouseId = (input.warehouseId ?? "").trim();

  try {
    const raw = await falabellaRequest(
      credentials,
      "UpdateStock",
      {
        SellerSku: sku,
        Quantity: String(quantity),
        ...(warehouseId ? { SellerWarehouseId: warehouseId } : {}),
      },
      "POST"
    );
    const error = falabellaError(raw);
    if (error) {
      return { success: false, error: { message: error } };
    }
    return { success: true, data: { sku, quantity } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo actualizar el stock: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function updateStockStep(
  input: UpdateStockInput
): Promise<UpdateStockResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as FalabellaCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateStockStep.maxRetries = 0;

export const _integrationType = "falabella";
