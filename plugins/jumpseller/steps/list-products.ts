import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { JumpsellerCredentials } from "../credentials";

type Variant = { id?: number; sku?: string | null; price?: number | null; stock?: number | null };
type Product = { id?: number; name?: string; price?: number | null; stock?: number | null; variants?: Variant[] };

type Row = { id: number; name: string; sku: string; price: number | null; stock: number | null };

type Result =
  | { success: true; count: number; products: Row[]; truncated: boolean }
  | { success: false; error: string };

export type ListProductsInput = StepInput & { limit?: string; page?: string; integrationId?: string };

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

function toRow(product: Product): Row {
  const variant = product.variants?.[0];
  return {
    id: Number(product.id ?? 0),
    name: product.name ?? "",
    sku: String(variant?.sku ?? ""),
    price: product.price ?? variant?.price ?? null,
    stock: product.stock ?? variant?.stock ?? null,
  };
}

async function stepHandler(input: ListProductsInput, credentials: JumpsellerCredentials): Promise<Result> {
  if (!hasJumpsellerCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const limit = Math.min(Math.max(Number(input.limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const page = Math.max(Number(input.page) || 1, 1);
  try {
    const data = (await jumpsellerRequest(credentials, "GET", "/products.json", undefined, { limit, page })) as
      | Product[]
      | { products?: Product[] };
    const products = Array.isArray(data) ? data : (data.products ?? []);
    return {
      success: true,
      count: products.length,
      products: products.map(toRow),
      truncated: products.length >= limit,
    };
  } catch (error) {
    return { success: false, error: `Failed to list products: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function listProductsStep(input: ListProductsInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listProductsStep.maxRetries = 0;

export const _integrationType = "jumpseller";
