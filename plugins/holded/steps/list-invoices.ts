import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasHoldedCredentials,
  NOT_CONFIGURED_ERROR,
  parseInvoices,
  holdedRequest,
  type HoldedInvoice,
} from "../api";
import type { HoldedCredentials } from "../credentials";

type ListInvoicesResult =
  | { success: true; data: { invoices: HoldedInvoice[]; count: number } }
  | { success: false; error: { message: string } };

export type ListInvoicesInput = StepInput & {
  limit?: string;
  integrationId?: string;
};

async function stepHandler(
  input: ListInvoicesInput,
  credentials: HoldedCredentials
): Promise<ListInvoicesResult> {
  if (!hasHoldedCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  try {
    const raw = await holdedRequest(credentials, "/api/v2/invoices");
    const invoices = parseInvoices(raw);
    const limit = Number(input.limit) || 0;
    const trimmed = limit > 0 ? invoices.slice(0, limit) : invoices;
    return { success: true, data: { invoices: trimmed, count: trimmed.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar las facturas: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listInvoicesStep(
  input: ListInvoicesInput
): Promise<ListInvoicesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as HoldedCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listInvoicesStep.maxRetries = 0;

export const _integrationType = "holded";
