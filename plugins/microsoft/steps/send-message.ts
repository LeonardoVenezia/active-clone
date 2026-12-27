import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR, recipients } from "../graph-api";

type SendMessageResult =
  | { success: true; data: { sent: boolean } }
  | { success: false; error: { message: string } };

export type SendMessageCoreInput = {
  to: string;
  subject: string;
  body: string;
  cc?: string;
  bcc?: string;
  isHtml?: string;
};

export type SendMessageInput = StepInput &
  SendMessageCoreInput & { integrationId?: string };

async function stepHandler(
  input: SendMessageCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<SendMessageResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!input.to || input.subject === undefined) {
    return { success: false, error: { message: "Faltan destinatario o asunto" } };
  }

  const result = await graphFetch(integrationId, credentials, "/me/sendMail", {
    method: "POST",
    body: {
      message: {
        subject: input.subject,
        body: {
          contentType: input.isHtml === "true" ? "HTML" : "Text",
          content: input.body,
        },
        toRecipients: recipients(input.to),
        ...(input.cc ? { ccRecipients: recipients(input.cc) } : {}),
        ...(input.bcc ? { bccRecipients: recipients(input.bcc) } : {}),
      },
      saveToSentItems: true,
    },
  });
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  return { success: true, data: { sent: true } };
}

export async function sendMessageStep(
  input: SendMessageInput
): Promise<SendMessageResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
sendMessageStep.maxRetries = 0;

export const _integrationType = "microsoft";
