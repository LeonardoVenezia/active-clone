import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { escapeXml, hasServientregaCredentials, NOT_CONFIGURED_ERROR, servientregaSoap } from "../soap";
import type { ServientregaCredentials } from "../credentials";

type Result = { success: true; raw: string } | { success: false; error: string };
export type ConsultarGuiasInput = StepInput & { numeroGuia: string; integrationId?: string };

async function stepHandler(input: ConsultarGuiasInput, credentials: ServientregaCredentials): Promise<Result> {
  if (!hasServientregaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  try {
    const raw = await servientregaSoap(
      credentials,
      "ConsultarGuiasByNumDocumento",
      `<numeroGuia>${escapeXml(input.numeroGuia ?? "")}</numeroGuia><Ide_CodFacturacion>${escapeXml(credentials.SERVIENTREGA_BILLING_CODE ?? "")}</Ide_CodFacturacion>`
    );
    return { success: true, raw };
  } catch (error) {
    return { success: false, error: `Failed to query the guides: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function consultarGuiasStep(input: ConsultarGuiasInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
consultarGuiasStep.maxRetries = 0;

export const _integrationType = "servientrega";
