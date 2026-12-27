import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { falabellaRequest, hasFalabellaCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { FalabellaCredentials } from "../credentials";

type Product = { SellerSku?: string; Name?: string; Price?: string | number; Quantity?: string | number };
type Response = { SuccessResponse?: { Body?: { Products?: { Product?: Product[] } } } };

type Result =
  | { success: true; count: number; products: { sku: string; name: string; price: string; quantity: string }[] }
  | { success: false; error: string };

export type GetProductsInput = StepInput & { limit?: string; filter?: string; integrationId?: string };

async function stepHandler(input: GetProductsInput, credentials: FalabellaCredentials): Promise<Result> {
  if (!hasFalabellaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  try {
    const data = (await falabellaRequest(credentials, "GetProducts", {
      Limit: String(Number(input.limit) || 50),
      Filter: input.filter || "all",
    })) as Response;
    const products = data.SuccessResponse?.Body?.Products?.Product ?? [];
    return {
      success: true,
      count: products.length,
      products: products.map((product) => ({
        sku: product.SellerSku ?? "",
        name: product.Name ?? "",
        price: product.Price === undefined ? "" : String(product.Price),
        quantity: product.Quantity === undefined ? "" : String(product.Quantity),
      })),
    };
  } catch (error) {
    return { success: false, error: `Failed to get products: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getProductsStep(input: GetProductsInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getProductsStep.maxRetries = 0;

export const _integrationType = "falabella";
