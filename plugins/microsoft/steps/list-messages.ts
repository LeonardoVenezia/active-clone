import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR } from "../graph-api";

type MailSummary = {
  id: string;
  from: string;
  subject: string;
  receivedAt: string;
  preview: string;
  isRead: boolean;
};

type ListMessagesResult =
  | { success: true; data: { messages: MailSummary[]; count: number } }
  | { success: false; error: { message: string } };

export type ListMessagesCoreInput = {
  query?: string;
  limit?: string | number;
  folder?: string;
};

export type ListMessagesInput = StepInput &
  ListMessagesCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListMessagesCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<ListMessagesResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  const limit = Math.min(Math.max(Number(input.limit ?? 10) || 10, 1), 50);
  const folder = input.folder || "inbox";
  const params = new URLSearchParams({
    $top: String(limit),
    $select: "id,subject,from,receivedDateTime,bodyPreview,isRead",
  });
  if (input.query) {
    // Graph no deja combinar $search con $orderby.
    params.set("$search", `"${input.query.replace(/"/g, "")}"`);
  } else {
    params.set("$orderby", "receivedDateTime desc");
  }

  const result = await graphFetch(
    integrationId,
    credentials,
    `/me/mailFolders/${encodeURIComponent(folder)}/messages?${params.toString()}`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    value?: {
      id?: string;
      subject?: string;
      receivedDateTime?: string;
      bodyPreview?: string;
      isRead?: boolean;
      from?: { emailAddress?: { address?: string; name?: string } };
    }[];
  };
  const messages = (data.value ?? []).map((message) => ({
    id: message.id ?? "",
    from:
      message.from?.emailAddress?.address ??
      message.from?.emailAddress?.name ??
      "",
    subject: message.subject ?? "(sin asunto)",
    receivedAt: message.receivedDateTime ?? "",
    preview: message.bodyPreview ?? "",
    isRead: message.isRead ?? false,
  }));
  return { success: true, data: { messages, count: messages.length } };
}

export async function listMessagesStep(
  input: ListMessagesInput
): Promise<ListMessagesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
listMessagesStep.maxRetries = 0;

export const _integrationType = "microsoft";
