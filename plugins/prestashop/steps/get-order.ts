import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasPrestashopCredentials, NOT_CONFIGURED_ERROR, prestashopRequest, unwrapCollection } from "../api";
import type { PrestashopCredentials } from "../credentials";

type Row = { product_name?: string; product_reference?: string; product_quantity?: number | string; unit_price_tax_incl?: number | string };
type Order = { id?: number | string; reference?: string; current_state?: number | string; total_paid?: number | string; date_add?: string; associations?: { order_rows?: { order_row?: Row[] } | Row[] } };

type Result =
  | {
      success: true;
      id: number;
      reference: string;
      state: number;
      totalPaid: string;
      rows: { product: string; reference: string; quantity: number; unitPrice: string }[];
    }
  | { success: false; error: string };

export type GetOrderInput = StepInput & { orderId: string; integrationId?: string };

async function stepHandler(input: GetOrderInput, credentials: PrestashopCredentials): Promise<Result> {
  if (!hasPrestashopCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const orderId = Number(input.orderId);
  if (!Number.isFinite(orderId) || orderId <= 0) return { success: false, error: "Order ID must be a number" };
  try {
    const data = (await prestashopRequest(credentials, "GET", `/orders/${orderId}`)) as { order?: Order } & Order;
    const order = (data.order ?? data) as Order;
    const rowsRaw = order.associations?.order_rows;
    const rows = Array.isArray(rowsRaw) ? rowsRaw : (rowsRaw?.order_row ?? []);
    return {
      success: true,
      id: Number(order.id ?? orderId),
      reference: order.reference ?? "",
      state: Number(order.current_state ?? 0),
      totalPaid: order.total_paid === undefined ? "" : String(order.total_paid),
      rows: rows.map((row) => ({
        product: row.product_name ?? "",
        reference: row.product_reference ?? "",
        quantity: Number(row.product_quantity ?? 0),
        unitPrice: row.unit_price_tax_incl === undefined ? "" : String(row.unit_price_tax_incl),
      })),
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

export const _integrationType = "prestashop";
