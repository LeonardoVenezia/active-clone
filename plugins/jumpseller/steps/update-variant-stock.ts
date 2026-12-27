import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { JumpsellerCredentials } from "../credentials";

type Variant = { id?: number; stock?: number | null; stock_unlimited?: boolean };

type Result =
  | { success: true; variantId: number; stock: number | null; stockUnlimited: boolean }
  | { success: false; error: string };

export type UpdateVariantStockInput = StepInput & {
  productId: string;
  variantId: string;
  stock: string;
  stockUnlimited?: string;
  integrationId?: string;
};

async function stepHandler(input: UpdateVariantStockInput, credentials: JumpsellerCredentials): Promise<Result> {
  if (!hasJumpsellerCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const productId = Number(input.productId);
  const variantId = Number(input.variantId);
  const stock = Number(input.stock);
  if (!(Number.isFinite(productId) && productId > 0)) return { success: false, error: "Product ID must be a number" };
  if (!(Number.isFinite(variantId) && variantId > 0)) return { success: false, error: "Variant ID must be a number" };
  if (!(Number.isFinite(stock) && stock >= 0)) return { success: false, error: "Stock must be a number of zero or more" };

  const unlimited = input.stockUnlimited === "true" ? true : input.stockUnlimited === "false" ? false : undefined;
  try {
    const data = (await jumpsellerRequest(credentials, "PUT", `/products/${productId}/variants/${variantId}.json`, {
      variant: { stock, ...(unlimited === undefined ? {} : { stock_unlimited: unlimited }) },
    })) as { variant?: Variant } & Variant;
    const variant = (data.variant ?? data) as Variant;
    return {
      success: true,
      variantId: Number(variant.id ?? variantId),
      stock: variant.stock ?? stock,
      stockUnlimited: Boolean(variant.stock_unlimited),
    };
  } catch (error) {
    return { success: false, error: `Failed to update the stock: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function updateVariantStockStep(input: UpdateVariantStockInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateVariantStockStep.maxRetries = 0;

export const _integrationType = "jumpseller";
