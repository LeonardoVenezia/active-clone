import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { ESTAFETA_NS, ESTAFETA_QUOTE_URL, estafetaSoap, escapeXml, hasEstafetaSoapCredentials, SOAP_NOT_CONFIGURED, tagValue } from "../soap";
import type { EstafetaCredentials } from "../credentials";

type Result = { success: true; errorCode: string; description: string; raw: string } | { success: false; error: string };

export type QuoteFrequencyInput = StepInput & {
  origin: string;
  destination: string;
  weightKg: string;
  lengthCm: string;
  heightCm: string;
  widthCm: string;
  isPackage?: string;
  integrationId?: string;
};

async function stepHandler(input: QuoteFrequencyInput, credentials: EstafetaCredentials): Promise<Result> {
  if (!hasEstafetaSoapCredentials(credentials)) return { success: false, error: SOAP_NOT_CONFIGURED };
  const isPackage = input.isPackage === "false" ? false : true;
  const body = `<FrecuenciaCotizador xmlns="${ESTAFETA_NS}">
  <idusuario>0</idusuario>
  <usuario>${escapeXml(credentials.ESTAFETA_LOGIN ?? "")}</usuario>
  <contra>${escapeXml(credentials.ESTAFETA_PASSWORD ?? "")}</contra>
  <esFrecuencia>true</esFrecuencia>
  <esLista>true</esLista>
  <tipoEnvio>
    <EsPaquete>${isPackage}</EsPaquete>
    <Largo>${escapeXml(input.lengthCm ?? "0")}</Largo>
    <Peso>${escapeXml(input.weightKg ?? "0")}</Peso>
    <Alto>${escapeXml(input.heightCm ?? "0")}</Alto>
    <Ancho>${escapeXml(input.widthCm ?? "0")}</Ancho>
  </tipoEnvio>
  <datosOrigen><string>${escapeXml(input.origin ?? "")}</string></datosOrigen>
  <datosDestino><string>${escapeXml(input.destination ?? "")}</string></datosDestino>
</FrecuenciaCotizador>`;
  try {
    const raw = await estafetaSoap(ESTAFETA_QUOTE_URL, `${ESTAFETA_NS}FrecuenciaCotizador`, body);
    return { success: true, errorCode: tagValue(raw, "errorCode"), description: tagValue(raw, "errorCodeDescriptionSPA"), raw };
  } catch (error) {
    return { success: false, error: `Failed to quote: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function quoteFrequencyStep(input: QuoteFrequencyInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
quoteFrequencyStep.maxRetries = 0;

export const _integrationType = "estafeta";
