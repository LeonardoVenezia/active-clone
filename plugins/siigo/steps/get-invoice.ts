import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasSiigoCredentials,
  NOT_CONFIGURED_ERROR,
  parseInvoice,
  siigoRequest,
  type SiigoInvoice,
} from "../api";
import type { SiigoCredentials } from "../credentials";

type GetInvoiceResult =
  | { success: true; data: SiigoInvoice }
  | { success: false; error: { message: string } };

export type GetInvoiceInput = StepInput & {
  invoiceId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetInvoiceInput,
  credentials: SiigoCredentials
): Promise<GetInvoiceResult> {
  if (!hasSiigoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const invoiceId = (input.invoiceId ?? "").trim();
  if (!invoiceId) {
    return { success: false, error: { message: "Falta el id de la factura" } };
  }
  try {
    const raw = await siigoRequest(
      credentials,
      `/v1/invoices/${encodeURIComponent(invoiceId)}`
    );
    return { success: true, data: parseInvoice(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer la factura: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getInvoiceStep(
  input: GetInvoiceInput
): Promise<GetInvoiceResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as SiigoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getInvoiceStep.maxRetries = 0;

export const _integrationType = "siigo";
