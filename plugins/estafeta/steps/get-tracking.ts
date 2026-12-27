import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { ESTAFETA_NS, ESTAFETA_TRACKING_URL, estafetaSoap, escapeXml, hasEstafetaSoapCredentials, SOAP_NOT_CONFIGURED, tagValue } from "../soap";
import type { EstafetaCredentials } from "../credentials";

type Result =
  | { success: true; errorCode: string; description: string; raw: string }
  | { success: false; error: string };

export type GetTrackingInput = StepInput & { waybill: string; integrationId?: string };

async function stepHandler(input: GetTrackingInput, credentials: EstafetaCredentials): Promise<Result> {
  if (!hasEstafetaSoapCredentials(credentials)) return { success: false, error: SOAP_NOT_CONFIGURED };
  const waybill = input.waybill?.toString().trim();
  if (!waybill) return { success: false, error: "Waybill number is required" };
  const body = `<ExecuteQuery xmlns="${ESTAFETA_NS}">
  <suscriberId>${escapeXml(credentials.ESTAFETA_SUSCRIBER_ID ?? "")}</suscriberId>
  <login>${escapeXml(credentials.ESTAFETA_LOGIN ?? "")}</login>
  <password>${escapeXml(credentials.ESTAFETA_PASSWORD ?? "")}</password>
  <searchType>
    <waybillList><string>${escapeXml(waybill)}</string></waybillList>
    <type>L</type>
  </searchType>
  <searchConfiguration>
    <includeDimensions>false</includeDimensions>
    <includeSignature>false</includeSignature>
    <includeCustomerInfo>false</includeCustomerInfo>
  </searchConfiguration>
</ExecuteQuery>`;
  try {
    const raw = await estafetaSoap(ESTAFETA_TRACKING_URL, `${ESTAFETA_NS}ExecuteQuery`, body);
    return {
      success: true,
      errorCode: tagValue(raw, "errorCode"),
      description: tagValue(raw, "errorCodeDescriptionSPA"),
      raw,
    };
  } catch (error) {
    return { success: false, error: `Failed to query the waybill: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getTrackingStep(input: GetTrackingInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getTrackingStep.maxRetries = 0;

export const _integrationType = "estafeta";
