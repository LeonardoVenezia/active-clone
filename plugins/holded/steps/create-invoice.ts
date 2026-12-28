import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildInvoice,
  hasHoldedCredentials,
  NOT_CONFIGURED_ERROR,
  parseInvoice,
  holdedRequest,
  type HoldedInvoice,
} from "../api";
import type { HoldedCredentials } from "../credentials";

type CreateInvoiceResult =
  | { success: true; data: HoldedInvoice }
  | { success: false; error: { message: string } };

export type CreateInvoiceInput = StepInput & {
  contactId?: string;
  date?: string;
  dueDate?: string;
  description?: string;
  notes?: string;
  currency?: string;
  itemsJson?: string;
  integrationId?: string;
};

async function stepHandler(
  input: CreateInvoiceInput,
  credentials: HoldedCredentials
): Promise<CreateInvoiceResult> {
  if (!hasHoldedCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const built = buildInvoice(input);
  if ("error" in built) {
    return { success: false, error: { message: built.error } };
  }
  try {
    const raw = await holdedRequest(credentials, "/api/v2/invoices", {
      method: "POST",
      body: built.body,
    });
    return { success: true, data: parseInvoice(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear la factura: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createInvoiceStep(
  input: CreateInvoiceInput
): Promise<CreateInvoiceResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as HoldedCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createInvoiceStep.maxRetries = 0;

export const _integrationType = "holded";
