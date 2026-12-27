import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasShopifyCredentials,
  nodesOf,
  NOT_CONFIGURED_ERROR,
  parseOrderNode,
  shopifyGraphql,
  type ShopifyOrder,
} from "../api";
import type { ShopifyCredentials } from "../credentials";

type ListOrdersResult =
  | { success: true; data: { orders: ShopifyOrder[]; count: number } }
  | { success: false; error: { message: string } };

export type ListOrdersCoreInput = { query?: string; limit?: string };
export type ListOrdersInput = StepInput &
  ListOrdersCoreInput & { integrationId?: string };

const ORDER_FIELDS = `
  id
  name
  createdAt
  displayFinancialStatus
  displayFulfillmentStatus
  totalPriceSet { shopMoney { amount currencyCode } }
  customer { displayName email }
  lineItems(first: 10) { nodes { title quantity } }
`;

async function stepHandler(
  input: ListOrdersCoreInput,
  credentials: ShopifyCredentials
): Promise<ListOrdersResult> {
  if (!hasShopifyCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const limit = Math.min(Math.max(Number(input.limit) || 10, 1), 100);
  const query = (input.query ?? "").trim();
  try {
    const data = await shopifyGraphql(
      credentials,
      `query Orders($first: Int!, $query: String) {
        orders(first: $first, query: $query, sortKey: CREATED_AT, reverse: true) {
          nodes { ${ORDER_FIELDS} }
        }
      }`,
      { first: limit, query: query || null }
    );
    const orders = nodesOf(data.orders).map(parseOrderNode);
    return { success: true, data: { orders, count: orders.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los pedidos: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listOrdersStep(
  input: ListOrdersInput
): Promise<ListOrdersResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as ShopifyCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listOrdersStep.maxRetries = 0;

export const _integrationType = "shopify";
