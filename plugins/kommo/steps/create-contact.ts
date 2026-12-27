import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { contactField, hasKommoCredentials, kommoRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { KommoCredentials } from "../credentials";

type Result = { success: true; contactId: string; name: string } | { success: false; error: string };

type Input = StepInput & {
  name?: string;
  email?: string;
  phone?: string;
  position?: string;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: KommoCredentials): Promise<Result> {
  if (!hasKommoCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const name = String(input.name ?? "").trim();
  if (!name) return { success: false, error: "El nombre del contacto es obligatorio" };

  const fields = [
    String(input.email ?? "").trim() ? contactField("EMAIL", String(input.email).trim()) : null,
    String(input.phone ?? "").trim() ? contactField("PHONE", String(input.phone).trim()) : null,
    String(input.position ?? "").trim() ? contactField("POSITION", String(input.position).trim()) : null,
  ].filter((field): field is ReturnType<typeof contactField> => field !== null);

  try {
    const data = (await kommoRequest(credentials, "/contacts", {
      method: "POST",
      body: [
        {
          name,
          ...(fields.length > 0 ? { custom_fields_values: fields } : {}),
        },
      ],
    })) as { _embedded?: { contacts?: Array<{ id?: number | string }> } };
    const contactId = data._embedded?.contacts?.[0]?.id;
    if (contactId === undefined) {
      return { success: false, error: "Kommo no devolvió el ID del contacto creado" };
    }
    return { success: true, contactId: String(contactId), name };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo crear el contacto: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function createContactStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
createContactStep.maxRetries = 0;

export const _integrationType = "kommo";
