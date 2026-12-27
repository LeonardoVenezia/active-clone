import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { facturamaRequest, hasFacturamaCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { FacturamaCredentials } from "../credentials";

type Result = { success: true; id: string; motive: string } | { success: false; error: string };

type Input = StepInput & {
  cfdiId?: string;
  motive?: string;
  replacementUuid?: string;
  integrationId?: string;
};

// SAT cancellation motives: 01 comprobante con error, 02 operaciones no realizadas,
// 03 operaciones existentes, 04 sustitución (global invoice).
const MOTIVES = ["01", "02", "03", "04"];

async function stepHandler(input: Input, credentials: FacturamaCredentials): Promise<Result> {
  if (!hasFacturamaCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const cfdiId = String(input.cfdiId ?? "").trim();
  const motive = String(input.motive ?? "02").trim();
  if (!cfdiId) return { success: false, error: "El ID del CFDI es obligatorio" };
  if (!MOTIVES.includes(motive)) {
    return { success: false, error: `El motivo de cancelación debe ser uno de: ${MOTIVES.join(", ")}` };
  }

  const params = new URLSearchParams({ type: "issued", motive });
  const replacementUuid = String(input.replacementUuid ?? "").trim();
  if (replacementUuid) params.set("uuidReplacement", replacementUuid);

  try {
    await facturamaRequest(credentials, `/3/cfdis/${encodeURIComponent(cfdiId)}?${params.toString()}`, {
      method: "DELETE",
    });
    return { success: true, id: cfdiId, motive };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo cancelar el CFDI: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function cancelInvoiceStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
cancelInvoiceStep.maxRetries = 0;

export const _integrationType = "facturama";
