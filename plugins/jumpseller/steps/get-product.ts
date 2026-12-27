import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { JumpsellerCredentials } from "../credentials";

type Variant = { id?: number; sku?: string | null; price?: number | null; stock?: number | null; stock_unlimited?: boolean };
type Product = { id?: number; name?: string; price?: number | null; stock?: number | null; status?: string; variants?: Variant[] };

type Result =
  | {
      success: true;
      id: number;
      name: string;
      price: number | null;
      stock: number | null;
      status: string;
      variants: { id: number; sku: string; price: number | null; stock: number | null }[];
    }
  | { success: false; error: string };

export type GetProductInput = StepInput & { productId: string; integrationId?: string };

async function stepHandler(input: GetProductInput, credentials: JumpsellerCredentials): Promise<Result> {
  if (!hasJumpsellerCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const productId = Number(input.productId);
  if (!Number.isFinite(productId) || productId <= 0) return { success: false, error: "Product ID must be a number" };
  try {
    const data = (await jumpsellerRequest(credentials, "GET", `/products/${productId}.json`)) as { product?: Product } & Product;
    const product = (data.product ?? data) as Product;
    return {
      success: true,
      id: Number(product.id ?? productId),
      name: product.name ?? "",
      price: product.price ?? null,
      stock: product.stock ?? null,
      status: product.status ?? "",
      variants: (product.variants ?? []).map((variant) => ({
        id: Number(variant.id ?? 0),
        sku: String(variant.sku ?? ""),
        price: variant.price ?? null,
        stock: variant.stock ?? null,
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

export const _integrationType = "jumpseller";
