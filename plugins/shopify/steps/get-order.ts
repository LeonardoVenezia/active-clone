import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildGid,
  hasShopifyCredentials,
  NOT_CONFIGURED_ERROR,
  parseOrderNode,
  shopifyGraphql,
} from "../api";
import type { ShopifyCredentials } from "../credentials";

type GetOrderResult =
  | { success: true; data: ReturnType<typeof parseOrderNode> }
  | { success: false; error: { message: string } };

export type GetOrderCoreInput = { orderId: string };
export type GetOrderInput = StepInput &
  GetOrderCoreInput & { integrationId?: string };

async function stepHandler(
  input: GetOrderCoreInput,
  credentials: ShopifyCredentials
): Promise<GetOrderResult> {
  if (!hasShopifyCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const gid = buildGid("Order", input.orderId);
  if (!gid) {
    return {
      success: false,
      error: { message: "El ID del pedido tiene que ser numerico o un gid de Shopify" },
    };
  }
  try {
    const data = await shopifyGraphql(
      credentials,
      `query Order($id: ID!) {
        order(id: $id) {
          id
          name
          createdAt
          displayFinancialStatus
          displayFulfillmentStatus
          totalPriceSet { shopMoney { amount currencyCode } }
          customer { displayName email }
          lineItems(first: 50) { nodes { title quantity } }
        }
      }`,
      { id: gid }
    );
    if (!data.order) {
      return { success: false, error: { message: "No encontre ese pedido" } };
    }
    return { success: true, data: parseOrderNode(data.order) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer el pedido: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getOrderStep(
  input: GetOrderInput
): Promise<GetOrderResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as ShopifyCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderStep.maxRetries = 0;

export const _integrationType = "shopify";
