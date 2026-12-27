import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { JumpsellerCredentials } from "../credentials";

type LineItem = { name?: string; sku?: string; qty?: number; quantity?: number; price?: number | string | null };
type Address = { name?: string; address?: string; city?: string; region?: string; country?: string; postal_code?: string; phone?: string };
type Order = {
  id?: number;
  status?: string;
  total?: number | string | null;
  currency?: string;
  created_at?: string;
  customer?: { name?: string; email?: string };
  products?: LineItem[];
  shipping_address?: Address;
  tracking_number?: string;
  tracking_company?: string;
};

type Result =
  | {
      success: true;
      id: number;
      status: string;
      total: string;
      currency: string;
      createdAt: string;
      customer: { name: string; email: string };
      items: { name: string; sku: string; quantity: number; price: string }[];
      shipping: { address: string; city: string; region: string; trackingNumber: string; trackingCompany: string };
    }
  | { success: false; error: string };

export type GetOrderInput = StepInput & { orderId: string; integrationId?: string };

async function stepHandler(input: GetOrderInput, credentials: JumpsellerCredentials): Promise<Result> {
  if (!hasJumpsellerCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const orderId = Number(input.orderId);
  if (!Number.isFinite(orderId) || orderId <= 0) return { success: false, error: "Order ID must be a number" };
  try {
    const data = (await jumpsellerRequest(credentials, "GET", `/orders/${orderId}.json`)) as { order?: Order } & Order;
    const order = (data.order ?? data) as Order;
    const address = order.shipping_address ?? {};
    return {
      success: true,
      id: Number(order.id ?? orderId),
      status: order.status ?? "",
      total: order.total === null || order.total === undefined ? "" : String(order.total),
      currency: order.currency ?? "",
      createdAt: order.created_at ?? "",
      customer: { name: order.customer?.name ?? "", email: order.customer?.email ?? "" },
      items: (order.products ?? []).map((item) => ({
        name: item.name ?? "",
        sku: item.sku ?? "",
        quantity: Number(item.qty ?? item.quantity ?? 1),
        price: item.price === null || item.price === undefined ? "" : String(item.price),
      })),
      shipping: {
        address: address.address ?? "",
        city: address.city ?? "",
        region: address.region ?? "",
        trackingNumber: order.tracking_number ?? "",
        trackingCompany: order.tracking_company ?? "",
      },
    };
  } catch (error) {
    return { success: false, error: `Failed to get the order: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getOrderStep(input: GetOrderInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getOrderStep.maxRetries = 0;

export const _integrationType = "jumpseller";
