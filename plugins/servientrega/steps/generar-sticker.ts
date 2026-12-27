import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { escapeXml, hasServientregaCredentials, NOT_CONFIGURED_ERROR, servientregaSoap } from "../soap";
import type { ServientregaCredentials } from "../credentials";

type Result = { success: true; raw: string } | { success: false; error: string };
export type GenerarStickerInput = StepInput & { numGuia: string; numGuiaFinal: string; formato?: string; integrationId?: string };

async function stepHandler(input: GenerarStickerInput, credentials: ServientregaCredentials): Promise<Result> {
  if (!hasServientregaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  try {
    const raw = await servientregaSoap(
      credentials,
      "GenerarGuiaSticker",
      `<num_Guia>${escapeXml(input.numGuia ?? "")}</num_Guia><num_GuiaFinal>${escapeXml(input.numGuiaFinal ?? input.numGuia ?? "")}</num_GuiaFinal><ide_CodFacturacion>${escapeXml(credentials.SERVIENTREGA_BILLING_CODE ?? "")}</ide_CodFacturacion><sFormatoImpresionGuia>${escapeXml(input.formato ?? "1")}</sFormatoImpresionGuia><interno>false</interno>`
    );
    return { success: true, raw };
  } catch (error) {
    return { success: false, error: `Failed to generate the sticker: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function generarStickerStep(input: GenerarStickerInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
generarStickerStep.maxRetries = 0;

export const _integrationType = "servientrega";
