import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasKommoCredentials, kommoRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { KommoCredentials } from "../credentials";

type Result = { success: true; leadId: string; name: string } | { success: false; error: string };

type Input = StepInput & {
  name?: string;
  price?: string | number;
  contactId?: string | number;
  pipelineId?: string | number;
  statusId?: string | number;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: KommoCredentials): Promise<Result> {
  if (!hasKommoCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const name = String(input.name ?? "").trim();
  if (!name) return { success: false, error: "El nombre del lead es obligatorio" };

  const price = Number(String(input.price ?? "").replace(",", "."));
  const contactId = Number(String(input.contactId ?? "").trim());
  const pipelineId = Number(String(input.pipelineId ?? "").trim());
  const statusId = Number(String(input.statusId ?? "").trim());

  const lead: Record<string, unknown> = { name };
  if (Number.isFinite(price) && price > 0) lead.price = price;
  if (Number.isFinite(pipelineId) && pipelineId > 0) lead.pipeline_id = pipelineId;
  if (Number.isFinite(statusId) && statusId > 0) lead.status_id = statusId;
  if (Number.isFinite(contactId) && contactId > 0) {
    lead._embedded = { contacts: [{ id: contactId }] };
  }

  try {
    const data = (await kommoRequest(credentials, "/leads", {
      method: "POST",
      body: [lead],
    })) as { _embedded?: { leads?: Array<{ id?: number | string }> } };
    const leadId = data._embedded?.leads?.[0]?.id;
    if (leadId === undefined) {
      return { success: false, error: "Kommo no devolvió el ID del lead creado" };
    }
    return { success: true, leadId: String(leadId), name };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo crear el lead: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function createLeadStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
createLeadStep.maxRetries = 0;

export const _integrationType = "kommo";
