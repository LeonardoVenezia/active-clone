import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasWooCredentials,
  NOT_CONFIGURED_ERROR,
  parseProduct,
  wooRequest,
  type WooProduct,
} from "../api";
import type { WoocommerceCredentials } from "../credentials";

type ListProductsResult =
  | { success: true; data: { products: WooProduct[]; count: number } }
  | { success: false; error: { message: string } };

export type ListProductsCoreInput = {
  search?: string;
  status?: string;
  perPage?: string;
};
export type ListProductsInput = StepInput &
  ListProductsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListProductsCoreInput,
  credentials: WoocommerceCredentials
): Promise<ListProductsResult> {
  if (!hasWooCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const perPage = Math.min(Math.max(Number(input.perPage) || 10, 1), 100);
  try {
    const raw = await wooRequest(credentials, "GET", "/products", {
      query: {
        search: input.search ?? "",
        status: input.status ?? "any",
        per_page: perPage,
      },
    });
    const products = (Array.isArray(raw) ? raw : []).map(parseProduct);
    return { success: true, data: { products, count: products.length } };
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
    ? ((await fetchCredentials(input.integrationId)) as WoocommerceCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listProductsStep.maxRetries = 0;

export const _integrationType = "woocommerce";
