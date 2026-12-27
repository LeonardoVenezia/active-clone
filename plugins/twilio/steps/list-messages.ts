import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasTwilioCredentials,
  NOT_CONFIGURED_ERROR,
  parseMessages,
  twilioRequest,
  type TwilioMessage,
} from "../api";
import type { TwilioCredentials } from "../credentials";

type ListMessagesResult =
  | { success: true; data: { messages: TwilioMessage[]; count: number } }
  | { success: false; error: { message: string } };

export type ListMessagesCoreInput = { limit?: string; to?: string };
export type ListMessagesInput = StepInput &
  ListMessagesCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListMessagesCoreInput,
  credentials: TwilioCredentials
): Promise<ListMessagesResult> {
  if (!hasTwilioCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const limit = Math.min(Math.max(Number(input.limit) || 20, 1), 200);
  const query = new URLSearchParams({ PageSize: String(limit) });
  const to = (input.to ?? "").trim();
  if (to) {
    query.set("To", to);
  }
  try {
    const raw = await twilioRequest(
      credentials,
      "GET",
      `/Messages.json?${query.toString()}`
    );
    const messages = parseMessages(raw).slice(0, limit);
    return { success: true, data: { messages, count: messages.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los mensajes: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listMessagesStep(
  input: ListMessagesInput
): Promise<ListMessagesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as TwilioCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listMessagesStep.maxRetries = 0;

export const _integrationType = "twilio";
