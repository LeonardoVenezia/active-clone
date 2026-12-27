import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildGid,
  hasShopifyCredentials,
  NOT_CONFIGURED_ERROR,
  numericId,
  shopifyGraphql,
} from "../api";
import type { ShopifyCredentials } from "../credentials";

type UpdateProductStatusResult =
  | { success: true; data: { id: string; status: string } }
  | { success: false; error: { message: string } };

export type UpdateProductStatusCoreInput = {
  productId: string;
  status: string;
};
export type UpdateProductStatusInput = StepInput &
  UpdateProductStatusCoreInput & { integrationId?: string };

const STATUSES = new Set(["ACTIVE", "DRAFT", "ARCHIVED"]);

async function stepHandler(
  input: UpdateProductStatusCoreInput,
  credentials: ShopifyCredentials
): Promise<UpdateProductStatusResult> {
  if (!hasShopifyCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const gid = buildGid("Product", input.productId);
  if (!gid) {
    return {
      success: false,
      error: { message: "El ID del producto tiene que ser numerico o un gid de Shopify" },
    };
  }
  const status = (input.status ?? "").trim().toUpperCase();
  if (!STATUSES.has(status)) {
    return {
      success: false,
      error: { message: "Estado invalido: ACTIVE, DRAFT o ARCHIVED" },
    };
  }
  try {
    const data = await shopifyGraphql(
      credentials,
      `mutation ProductStatus($product: ProductUpdateInput!) {
        productUpdate(product: $product) {
          product { id status }
          userErrors { field message }
        }
      }`,
      { product: { id: gid, status } }
    );
    const result = data.productUpdate as
      | { product?: { id?: unknown; status?: unknown }; userErrors?: Array<{ message?: unknown }> }
      | undefined;
    const errors = (result?.userErrors ?? [])
      .map((item) => (typeof item.message === "string" ? item.message : ""))
      .filter(Boolean);
    if (errors.length) {
      return { success: false, error: { message: errors.join("; ") } };
    }
    return {
      success: true,
      data: {
        id: numericId(result?.product?.id) || numericId(gid),
        status: typeof result?.product?.status === "string" ? result.product.status : status,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo cambiar el estado: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function updateProductStatusStep(
  input: UpdateProductStatusInput
): Promise<UpdateProductStatusResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as ShopifyCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateProductStatusStep.maxRetries = 0;

export const _integrationType = "shopify";
