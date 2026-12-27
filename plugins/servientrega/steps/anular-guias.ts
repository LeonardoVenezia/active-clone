import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { escapeXml, hasServientregaCredentials, NOT_CONFIGURED_ERROR, servientregaSoap } from "../soap";
import type { ServientregaCredentials } from "../credentials";

type Result = { success: true; raw: string } | { success: false; error: string };
export type AnularGuiasInput = StepInput & { numGuia: string; numGuiaFinal: string; integrationId?: string };

async function stepHandler(input: AnularGuiasInput, credentials: ServientregaCredentials): Promise<Result> {
  if (!hasServientregaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  try {
    const raw = await servientregaSoap(
      credentials,
      "AnularGuias",
      `<num_Guia>${escapeXml(input.numGuia ?? "")}</num_Guia><num_GuiaFinal>${escapeXml(input.numGuiaFinal ?? input.numGuia ?? "")}</num_GuiaFinal>`
    );
    return { success: true, raw };
  } catch (error) {
    return { success: false, error: `Failed to void the guides: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function anularGuiasStep(input: AnularGuiasInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
anularGuiasStep.maxRetries = 0;

export const _integrationType = "servientrega";
