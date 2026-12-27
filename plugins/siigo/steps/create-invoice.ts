import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildInvoice,
  hasSiigoCredentials,
  NOT_CONFIGURED_ERROR,
  parseInvoice,
  siigoRequest,
  type InvoiceInput,
  type SiigoInvoice,
} from "../api";
import type { SiigoCredentials } from "../credentials";

type CreateInvoiceResult =
  | { success: true; data: SiigoInvoice }
  | { success: false; error: { message: string } };

export type CreateInvoiceInput = StepInput &
  InvoiceInput & { integrationId?: string };

async function stepHandler(
  input: InvoiceInput,
  credentials: SiigoCredentials
): Promise<CreateInvoiceResult> {
  if (!hasSiigoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const built = buildInvoice(input);
  if ("error" in built) {
    return { success: false, error: { message: built.error } };
  }
  try {
    const raw = await siigoRequest(credentials, "/v1/invoices", {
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
    ? ((await fetchCredentials(input.integrationId)) as SiigoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createInvoiceStep.maxRetries = 0;

export const _integrationType = "siigo";
