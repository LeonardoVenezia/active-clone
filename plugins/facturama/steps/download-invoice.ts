import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { facturamaDownload, hasFacturamaCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { FacturamaCredentials } from "../credentials";

type Result =
  | { success: true; format: string; contentType: string; bytes: number; base64: string; xml?: string }
  | { success: false; error: string };

type Input = StepInput & { cfdiId?: string; format?: string; integrationId?: string };

const FORMATS = ["pdf", "xml", "html"];

async function stepHandler(input: Input, credentials: FacturamaCredentials): Promise<Result> {
  if (!hasFacturamaCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const cfdiId = String(input.cfdiId ?? "").trim();
  const format = String(input.format ?? "pdf").trim().toLowerCase();
  if (!cfdiId) return { success: false, error: "El ID del CFDI es obligatorio" };
  if (!FORMATS.includes(format)) {
    return { success: false, error: `El formato debe ser uno de: ${FORMATS.join(", ")}` };
  }

  try {
    const file = await facturamaDownload(
      credentials,
      `/Cfdi/${format}/issued/${encodeURIComponent(cfdiId)}`
    );
    const xml = format === "xml" ? Buffer.from(file.base64, "base64").toString("utf8") : undefined;
    return { success: true, format, ...file, ...(xml ? { xml } : {}) };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo descargar el CFDI: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function downloadInvoiceStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
downloadInvoiceStep.maxRetries = 0;

export const _integrationType = "facturama";
