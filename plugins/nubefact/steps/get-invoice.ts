import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasNubefactCredentials, nubefactPost, NOT_CONFIGURED_ERROR } from "../api";
import type { NubefactCredentials } from "../credentials";

type Result = { success: true; invoice: Record<string, unknown> } | { success: false; error: string };

type Input = StepInput & {
  documentType?: string | number;
  serie?: string;
  numero?: string | number;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: NubefactCredentials): Promise<Result> {
  if (!hasNubefactCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const serie = String(input.serie ?? "").trim();
  const numero = Number(String(input.numero ?? "").trim());
  if (!serie) return { success: false, error: "La serie es obligatoria" };
  if (!Number.isFinite(numero) || numero <= 0) {
    return { success: false, error: "El número de comprobante es obligatorio" };
  }

  try {
    const response = await nubefactPost(credentials, {
      operacion: "consultar_comprobante",
      tipo_de_comprobante: Number(input.documentType ?? 1),
      serie,
      numero,
    });
    return { success: true, invoice: response };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo consultar el comprobante: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function getInvoiceStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getInvoiceStep.maxRetries = 0;

export const _integrationType = "nubefact";
