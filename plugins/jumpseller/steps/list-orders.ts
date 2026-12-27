import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { JumpsellerCredentials } from "../credentials";

type Customer = { name?: string; email?: string };
type Order = {
  id?: number;
  status?: string;
  total?: number | string | null;
  currency?: string;
  created_at?: string;
  customer?: Customer;
  shipping_status?: string;
};

type Row = { id: number; status: string; total: string; currency: string; createdAt: string; customer: string };

type Result =
  | { success: true; count: number; orders: Row[]; truncated: boolean }
  | { success: false; error: string };

export type ListOrdersInput = StepInput & {
  status?: string;
  fulfillment?: string;
  dateFilter?: string;
  limit?: string;
  page?: string;
  integrationId?: string;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

async function stepHandler(input: ListOrdersInput, credentials: JumpsellerCredentials): Promise<Result> {
  if (!hasJumpsellerCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const limit = Math.min(Math.max(Number(input.limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const page = Math.max(Number(input.page) || 1, 1);
  try {
    const data = (await jumpsellerRequest(credentials, "GET", "/orders.json", undefined, {
      status_filters: input.status || undefined,
      fulfillment_filters: input.fulfillment || undefined,
      dateFilter: input.dateFilter || undefined,
      limit,
      page,
    })) as Order[] | { orders?: Order[] };
    const orders = Array.isArray(data) ? data : (data.orders ?? []);
    return {
      success: true,
      count: orders.length,
      orders: orders.map((order) => ({
        id: Number(order.id ?? 0),
        status: order.status ?? "",
        total: order.total === null || order.total === undefined ? "" : String(order.total),
        currency: order.currency ?? "",
        createdAt: order.created_at ?? "",
        customer: order.customer?.name ?? order.customer?.email ?? "",
      })),
      truncated: orders.length >= limit,
    };
  } catch (error) {
    return { success: false, error: `Failed to list orders: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function listOrdersStep(input: ListOrdersInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listOrdersStep.maxRetries = 0;

export const _integrationType = "jumpseller";
