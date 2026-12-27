import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasWooCredentials,
  NOT_CONFIGURED_ERROR,
  parseProduct,
  wooRequest,
} from "../api";
import type { WoocommerceCredentials } from "../credentials";

type UpdateStockResult =
  | { success: true; data: { id: number; name: string; stock: number | null } }
  | { success: false; error: { message: string } };

export type UpdateStockCoreInput = {
  productId: string;
  variationId?: string;
  stock: string;
};
export type UpdateStockInput = StepInput &
  UpdateStockCoreInput & { integrationId?: string };

async function stepHandler(
  input: UpdateStockCoreInput,
  credentials: WoocommerceCredentials
): Promise<UpdateStockResult> {
  if (!hasWooCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const productId = Number(input.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    return {
      success: false,
      error: { message: "El ID del producto tiene que ser un numero" },
    };
  }
  const stock = Number(input.stock);
  if (!Number.isInteger(stock) || stock < 0) {
    return {
      success: false,
      error: { message: "El stock tiene que ser un numero entero igual o mayor a 0" },
    };
  }
  const variationId = Number(input.variationId);
  const hasVariation = Number.isInteger(variationId) && variationId > 0;

  try {
    const path = hasVariation
      ? `/products/${productId}/variations/${variationId}`
      : `/products/${productId}`;
    const raw = await wooRequest(credentials, "PUT", path, {
      body: { stock_quantity: stock, manage_stock: true },
    });
    const product = parseProduct(raw);
    return {
      success: true,
      data: { id: product.id || productId, name: product.name, stock: product.stock ?? stock },
    };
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
    ? ((await fetchCredentials(input.integrationId)) as WoocommerceCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateStockStep.maxRetries = 0;

export const _integrationType = "woocommerce";
