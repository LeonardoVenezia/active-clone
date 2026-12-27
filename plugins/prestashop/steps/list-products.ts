import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasPrestashopCredentials, NOT_CONFIGURED_ERROR, prestashopRequest, unwrapCollection } from "../api";
import type { PrestashopCredentials } from "../credentials";

type Product = { id?: number | string; name?: string | Record<string, string>; reference?: string; price?: number | string };

type Result =
  | { success: true; count: number; products: { id: number; name: string; reference: string; price: string }[] }
  | { success: false; error: string };

export type ListProductsInput = StepInput & { limit?: string; offset?: string; integrationId?: string };

function productName(name: Product["name"]): string {
  if (!name) return "";
  if (typeof name === "string") return name;
  return Object.values(name)[0] ?? "";
}

async function stepHandler(input: ListProductsInput, credentials: PrestashopCredentials): Promise<Result> {
  if (!hasPrestashopCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  try {
    const data = await prestashopRequest(credentials, "GET", "/products", {
      limit: Number(input.limit) || 25,
      offset: Number(input.offset) || 0,
    });
    const products = unwrapCollection<Product>(data, "products");
    return {
      success: true,
      count: products.length,
      products: products.map((product) => ({
        id: Number(product.id ?? 0),
        name: productName(product.name),
        reference: product.reference ?? "",
        price: product.price === undefined ? "" : String(product.price),
      })),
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

export const _integrationType = "prestashop";
