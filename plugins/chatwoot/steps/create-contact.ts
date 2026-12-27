import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { chatwootRequest, hasChatwootCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { ChatwootCredentials } from "../credentials";

type Result = { success: true; contactId: string } | { success: false; error: string };

type Input = StepInput & {
  inboxId?: string | number;
  name?: string;
  email?: string;
  phone?: string;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: ChatwootCredentials): Promise<Result> {
  if (!hasChatwootCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const inboxId = String(input.inboxId ?? "").trim();
  const name = String(input.name ?? "").trim();
  if (!inboxId) return { success: false, error: "El ID de la bandeja es obligatorio" };
  if (!name) return { success: false, error: "El nombre del contacto es obligatorio" };

  try {
    const data = (await chatwootRequest(credentials, "/contacts", {
      method: "POST",
      body: {
        inbox_id: Number(inboxId),
        name,
        ...(String(input.email ?? "").trim() ? { email: String(input.email).trim() } : {}),
        ...(String(input.phone ?? "").trim() ? { phone_number: String(input.phone).trim() } : {}),
      },
    })) as { payload?: { contact?: { id?: number | string } } };
    return { success: true, contactId: String(data.payload?.contact?.id ?? "") };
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

export const _integrationType = "chatwoot";
