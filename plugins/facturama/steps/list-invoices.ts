import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { facturamaRequest, hasFacturamaCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { FacturamaCredentials } from "../credentials";

type Result =
  | { success: true; count: number; invoices: Array<Record<string, unknown>> }
  | { success: false; error: string };

type Input = StepInput & {
  page?: string | number;
  receiverRfc?: string;
  dateStart?: string;
  dateEnd?: string;
  status?: string;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: FacturamaCredentials): Promise<Result> {
  if (!hasFacturamaCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const params = new URLSearchParams({
    type: "issued",
    page: String(input.page ?? "0"),
  });
  const receiverRfc = String(input.receiverRfc ?? "").trim();
  if (receiverRfc) params.set("rfc", receiverRfc);
  const dateStart = String(input.dateStart ?? "").trim();
  if (dateStart) params.set("dateStart", dateStart);
  const dateEnd = String(input.dateEnd ?? "").trim();
  if (dateEnd) params.set("dateEnd", dateEnd);
  const status = String(input.status ?? "").trim();
  if (status) params.set("status", status);

  try {
    const data = await facturamaRequest(credentials, `/cfdi?${params.toString()}`);
    const invoices = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
    return { success: true, count: invoices.length, invoices };
  } catch (error) {
    return {
      success: false,
      error: `No se pudieron listar los CFDI: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function listInvoicesStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listInvoicesStep.maxRetries = 0;

export const _integrationType = "facturama";
