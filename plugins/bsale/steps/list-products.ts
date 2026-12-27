import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { type BsaleList, bsaleRequest, hasBsaleCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { BsaleCredentials } from "../credentials";

type Product = { id?: number; name?: string; code?: string; description?: string };

type Result =
  | { success: true; count: number; products: { id: number; name: string; code: string }[]; truncated: boolean }
  | { success: false; error: string };

export type ListProductsInput = StepInput & { limit?: string; offset?: string; integrationId?: string };

async function stepHandler(input: ListProductsInput, credentials: BsaleCredentials): Promise<Result> {
  if (!hasBsaleCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const limit = Math.min(Math.max(Number(input.limit) || 25, 1), 50);
  const offset = Math.max(Number(input.offset) || 0, 0);
  try {
    const data = (await bsaleRequest(credentials, "GET", "/products.json", { limit, offset })) as BsaleList<Product>;
    const items = data.items ?? [];
    return {
      success: true,
      count: Number(data.count ?? items.length),
      products: items.map((product) => ({
        id: Number(product.id ?? 0),
        name: product.name ?? "",
        code: product.code ?? "",
      })),
      truncated: offset + items.length < Number(data.count ?? items.length),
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

export const _integrationType = "bsale";
