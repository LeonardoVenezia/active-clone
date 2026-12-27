import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { JumpsellerCredentials } from "../credentials";

type Order = { id?: number; status?: string; tracking_number?: string };

type Result =
  | { success: true; id: number; status: string; trackingNumber: string }
  | { success: false; error: string };

export type UpdateOrderInput = StepInput & {
  orderId: string;
  status?: string;
  shipmentStatus?: string;
  trackingNumber?: string;
  trackingCompany?: string;
  trackingUrl?: string;
  integrationId?: string;
};

async function stepHandler(input: UpdateOrderInput, credentials: JumpsellerCredentials): Promise<Result> {
  if (!hasJumpsellerCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const orderId = Number(input.orderId);
  if (!Number.isFinite(orderId) || orderId <= 0) return { success: false, error: "Order ID must be a number" };

  const order: Record<string, string> = {};
  for (const [key, value] of Object.entries({
    status: input.status,
    shipment_status: input.shipmentStatus,
    tracking_number: input.trackingNumber,
    tracking_company: input.trackingCompany,
    tracking_url: input.trackingUrl,
  })) {
    const text = value?.toString().trim();
    if (text) order[key] = text;
  }
  if (Object.keys(order).length === 0) {
    return { success: false, error: "Set at least one field to change: status, shipment status or tracking data" };
  }
  try {
    const data = (await jumpsellerRequest(credentials, "PUT", `/orders/${orderId}.json`, { order })) as { order?: Order } & Order;
    const updated = (data.order ?? data) as Order;
    return {
      success: true,
      id: Number(updated.id ?? orderId),
      status: updated.status ?? order.status ?? "",
      trackingNumber: updated.tracking_number ?? order.tracking_number ?? "",
    };
  } catch (error) {
    return { success: false, error: `Failed to update the order: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function updateOrderStep(input: UpdateOrderInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateOrderStep.maxRetries = 0;

export const _integrationType = "jumpseller";
