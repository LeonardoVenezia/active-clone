import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { chatwootRequest, hasChatwootCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { ChatwootCredentials } from "../credentials";

type Result = { success: true; conversationId: string } | { success: false; error: string };

type Input = StepInput & {
  inboxId?: string | number;
  contactId?: string | number;
  sourceId?: string;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: ChatwootCredentials): Promise<Result> {
  if (!hasChatwootCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const inboxId = String(input.inboxId ?? "").trim();
  const contactId = String(input.contactId ?? "").trim();
  if (!inboxId) return { success: false, error: "El ID de la bandeja es obligatorio" };
  if (!contactId) return { success: false, error: "El ID del contacto es obligatorio" };

  try {
    const data = (await chatwootRequest(credentials, "/conversations", {
      method: "POST",
      body: {
        inbox_id: Number(inboxId),
        contact_id: Number(contactId),
        source_id: String(input.sourceId ?? "").trim() || `active-clone-${Date.now()}`,
        status: "open",
      },
    })) as { id?: number | string };
    return { success: true, conversationId: String(data.id ?? "") };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo crear la conversación: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function createConversationStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
createConversationStep.maxRetries = 0;

export const _integrationType = "chatwoot";
