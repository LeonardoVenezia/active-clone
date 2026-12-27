import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { chatwootRequest, hasChatwootCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { ChatwootCredentials } from "../credentials";

type Result =
  | { success: true; count: number; conversations: Array<Record<string, unknown>> }
  | { success: false; error: string };

type Input = StepInput & {
  status?: string;
  inboxId?: string | number;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: ChatwootCredentials): Promise<Result> {
  if (!hasChatwootCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const params = new URLSearchParams();
  const status = String(input.status ?? "").trim();
  if (status) params.set("status", status);
  const inboxId = String(input.inboxId ?? "").trim();
  if (inboxId) params.set("inbox_id", inboxId);

  try {
    const data = (await chatwootRequest(credentials, `/conversations?${params.toString()}`)) as {
      data?: { payload?: Array<Record<string, unknown>> };
    };
    const conversations = data.data?.payload ?? [];
    return { success: true, count: conversations.length, conversations };
  } catch (error) {
    return {
      success: false,
      error: `No se pudieron listar las conversaciones: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function listConversationsStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listConversationsStep.maxRetries = 0;

export const _integrationType = "chatwoot";
