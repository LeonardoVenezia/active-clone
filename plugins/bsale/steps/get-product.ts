import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { bsaleRequest, hasBsaleCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { BsaleCredentials } from "../credentials";

type Variant = { id?: number; code?: string; barCode?: string; description?: string };
type Product = { id?: number; name?: string; code?: string; variants?: { items?: Variant[] } | Variant[] };

type Result =
  | { success: true; id: number; name: string; variants: { id: number; code: string; barCode: string }[] }
  | { success: false; error: string };

export type GetProductInput = StepInput & { productId: string; integrationId?: string };

async function stepHandler(input: GetProductInput, credentials: BsaleCredentials): Promise<Result> {
  if (!hasBsaleCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const productId = Number(input.productId);
  if (!Number.isFinite(productId) || productId <= 0) return { success: false, error: "Product ID must be a number" };
  try {
    const product = (await bsaleRequest(credentials, "GET", `/products/${productId}.json`)) as Product;
    const variants = Array.isArray(product.variants) ? product.variants : (product.variants?.items ?? []);
    return {
      success: true,
      id: Number(product.id ?? productId),
      name: product.name ?? "",
      variants: variants.map((variant) => ({
        id: Number(variant.id ?? 0),
        code: variant.code ?? "",
        barCode: variant.barCode ?? "",
      })),
    };
  } catch (error) {
    return { success: false, error: `Failed to get the product: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getProductStep(input: GetProductInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getProductStep.maxRetries = 0;

export const _integrationType = "bsale";
