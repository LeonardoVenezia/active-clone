import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { facturamaRequest, hasFacturamaCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { FacturamaCredentials } from "../credentials";

type Result = { success: true; cfdi: Record<string, unknown> } | { success: false; error: string };

type Input = StepInput & { cfdiId?: string; integrationId?: string };

async function stepHandler(input: Input, credentials: FacturamaCredentials): Promise<Result> {
  if (!hasFacturamaCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const cfdiId = String(input.cfdiId ?? "").trim();
  if (!cfdiId) return { success: false, error: "El ID del CFDI es obligatorio" };

  try {
    const data = await facturamaRequest(
      credentials,
      `/cfdi/${encodeURIComponent(cfdiId)}?type=issued`
    );
    return { success: true, cfdi: (data ?? {}) as Record<string, unknown> };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo leer el CFDI: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function getInvoiceStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getInvoiceStep.maxRetries = 0;

export const _integrationType = "facturama";
