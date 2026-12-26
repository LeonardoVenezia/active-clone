import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { buildSendMessage, NOT_CONFIGURED_ERROR, telegramFetch } from "../api";
import type { TelegramCredentials } from "../credentials";

type Result =
  | { success: true; messageId: string; chatId: string }
  | { success: false; error: string };

export type SendMessageCoreInput = {
  chatId?: string;
  text?: string;
};

export type SendMessageInput = StepInput &
  SendMessageCoreInput & {
    integrationId?: string;
  };

async function stepHandler(
  input: SendMessageCoreInput,
  credentials: TelegramCredentials
): Promise<Result> {
  const token = credentials.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const built = buildSendMessage(input);
  if (!built.ok) {
    return { success: false, error: built.error };
  }

  const sent = await telegramFetch<{ message_id?: number }>(
    token,
    "sendMessage",
    built.body
  );
  if (!sent.ok) {
    return { success: false, error: sent.error };
  }

  return {
    success: true,
    messageId: String(sent.data?.message_id ?? ""),
    chatId: built.body.chat_id,
  };
}

export async function sendMessageStep(input: SendMessageInput): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
sendMessageStep.maxRetries = 0;

export const _integrationType = "telegram";
