import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { chatwootRequest, hasChatwootCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { ChatwootCredentials } from "../credentials";

type Result =
  | { success: true; messageId: string; conversationId: string; status: string }
  | { success: false; error: string };

type Input = StepInput & {
  conversationId?: string | number;
  content?: string;
  private?: string | boolean;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: ChatwootCredentials): Promise<Result> {
  if (!hasChatwootCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const conversationId = String(input.conversationId ?? "").trim();
  const content = String(input.content ?? "").trim();
  if (!conversationId) return { success: false, error: "El ID de la conversación es obligatorio" };
  // Va en la ruta de la API: sólo dígitos, si no un valor con "/" o ".." cambia
  // de endpoint.
  if (!/^\d+$/.test(conversationId)) {
    return { success: false, error: "El ID de la conversación tiene que ser un número" };
  }
  if (!content) return { success: false, error: "El mensaje no puede estar vacío" };
  const isPrivate = input.private === true || String(input.private ?? "").toLowerCase() === "true";

  try {
    const data = (await chatwootRequest(credentials, `/conversations/${conversationId}/messages`, {
      method: "POST",
      body: { content, message_type: "outgoing", private: isPrivate },
    })) as { id?: number | string; status?: string };
    return {
      success: true,
      messageId: String(data.id ?? ""),
      conversationId,
      status: String(data.status ?? ""),
    };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo enviar el mensaje: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function sendMessageStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
sendMessageStep.maxRetries = 0;

export const _integrationType = "chatwoot";
