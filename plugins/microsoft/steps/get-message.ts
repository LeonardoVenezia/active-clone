import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR } from "../graph-api";

type GetMessageResult =
  | {
      success: true;
      data: {
        id: string;
        from: string;
        to: string;
        cc: string;
        subject: string;
        receivedAt: string;
        body: string;
        isHtml: boolean;
        hasAttachments: boolean;
        webLink: string;
      };
    }
  | { success: false; error: { message: string } };

export type GetMessageCoreInput = { messageId: string };
export type GetMessageInput = StepInput &
  GetMessageCoreInput & { integrationId?: string };

type Address = { emailAddress?: { address?: string; name?: string } };

async function stepHandler(
  input: GetMessageCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<GetMessageResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!input.messageId) {
    return { success: false, error: { message: "Falta el ID del mensaje" } };
  }

  const result = await graphFetch(
    integrationId,
    credentials,
    `/me/messages/${encodeURIComponent(input.messageId)}?$select=id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,webLink`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    id?: string;
    subject?: string;
    receivedDateTime?: string;
    webLink?: string;
    hasAttachments?: boolean;
    body?: { contentType?: string; content?: string };
    from?: Address;
    toRecipients?: Address[];
    ccRecipients?: Address[];
  };
  const list = (items?: Address[]) =>
    (items ?? []).map((item) => item.emailAddress?.address ?? "").filter(Boolean).join(", ");

  return {
    success: true,
    data: {
      id: data.id ?? "",
      from: data.from?.emailAddress?.address ?? "",
      to: list(data.toRecipients),
      cc: list(data.ccRecipients),
      subject: data.subject ?? "",
      receivedAt: data.receivedDateTime ?? "",
      body: data.body?.content ?? "",
      isHtml: (data.body?.contentType ?? "").toLowerCase() === "html",
      hasAttachments: data.hasAttachments ?? false,
      webLink: data.webLink ?? "",
    },
  };
}

export async function getMessageStep(
  input: GetMessageInput
): Promise<GetMessageResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
getMessageStep.maxRetries = 0;

export const _integrationType = "microsoft";
