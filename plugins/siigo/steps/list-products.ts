import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasSiigoCredentials,
  NOT_CONFIGURED_ERROR,
  parseProducts,
  siigoRequest,
  type SiigoProduct,
} from "../api";
import type { SiigoCredentials } from "../credentials";

type ListProductsResult =
  | { success: true; data: { products: SiigoProduct[]; count: number } }
  | { success: false; error: { message: string } };

export type ListProductsInput = StepInput & {
  code?: string;
  limit?: string;
  integrationId?: string;
};

async function stepHandler(
  input: ListProductsInput,
  credentials: SiigoCredentials
): Promise<ListProductsResult> {
  if (!hasSiigoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const code = (input.code ?? "").trim();
  try {
    const raw = await siigoRequest(credentials, "/v1/products", {
      query: code ? { code } : {},
    });
    const products = parseProducts(raw);
    const limit = Number(input.limit) || 0;
    const trimmed = limit > 0 ? products.slice(0, limit) : products;
    return { success: true, data: { products: trimmed, count: trimmed.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los productos: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listProductsStep(
  input: ListProductsInput
): Promise<ListProductsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as SiigoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listProductsStep.maxRetries = 0;

export const _integrationType = "siigo";
