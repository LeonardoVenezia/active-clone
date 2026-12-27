import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasShopifyCredentials,
  nodesOf,
  NOT_CONFIGURED_ERROR,
  parseProductNode,
  shopifyGraphql,
  type ShopifyProduct,
} from "../api";
import type { ShopifyCredentials } from "../credentials";

type ListProductsResult =
  | { success: true; data: { products: ShopifyProduct[]; count: number } }
  | { success: false; error: { message: string } };

export type ListProductsCoreInput = { query?: string; limit?: string };
export type ListProductsInput = StepInput &
  ListProductsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListProductsCoreInput,
  credentials: ShopifyCredentials
): Promise<ListProductsResult> {
  if (!hasShopifyCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const limit = Math.min(Math.max(Number(input.limit) || 10, 1), 100);
  const query = (input.query ?? "").trim();
  try {
    const data = await shopifyGraphql(
      credentials,
      `query Products($first: Int!, $query: String) {
        products(first: $first, query: $query) {
          nodes {
            id
            title
            status
            totalInventory
            variants(first: 10) { nodes { id sku price inventoryQuantity } }
          }
        }
      }`,
      { first: limit, query: query || null }
    );
    const products = nodesOf(data.products).map(parseProductNode);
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
    ? ((await fetchCredentials(input.integrationId)) as ShopifyCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listProductsStep.maxRetries = 0;

export const _integrationType = "shopify";
