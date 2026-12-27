import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasKommoCredentials, kommoRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { KommoCredentials } from "../credentials";

type Result = { success: true; noteId: string; leadId: string } | { success: false; error: string };

type Input = StepInput & {
  leadId?: string | number;
  text?: string;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: KommoCredentials): Promise<Result> {
  if (!hasKommoCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const leadId = Number(String(input.leadId ?? "").trim());
  const text = String(input.text ?? "").trim();
  if (!Number.isFinite(leadId) || leadId <= 0) {
    return { success: false, error: "El ID del lead es obligatorio" };
  }
  if (!text) return { success: false, error: "La nota no puede estar vacía" };

  try {
    const data = (await kommoRequest(credentials, "/leads/notes", {
      method: "POST",
      body: [{ entity_id: leadId, note_type: "common", params: { text } }],
    })) as { _embedded?: { notes?: Array<{ id?: number | string }> } };
    const noteId = data._embedded?.notes?.[0]?.id;
    if (noteId === undefined) {
      return { success: false, error: "Kommo no devolvió el ID de la nota" };
    }
    return { success: true, noteId: String(noteId), leadId: String(leadId) };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo agregar la nota: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function addNoteStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
addNoteStep.maxRetries = 0;

export const _integrationType = "kommo";
