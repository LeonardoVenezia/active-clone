import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  brevoRequest,
  hasBrevoCredentials,
  NOT_CONFIGURED_ERROR,
  parseRecipients,
} from "../api";
import type { BrevoCredentials } from "../credentials";

type SendEmailResult =
  | { success: true; data: { messageId: string; recipients: number } }
  | { success: false; error: { message: string } };

export type SendEmailCoreInput = {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
  senderName?: string;
  senderEmail?: string;
};
export type SendEmailInput = StepInput &
  SendEmailCoreInput & { integrationId?: string };

async function stepHandler(
  input: SendEmailCoreInput,
  credentials: BrevoCredentials
): Promise<SendEmailResult> {
  if (!hasBrevoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const recipients = parseRecipients(input.to);
  if (!recipients.length) {
    return { success: false, error: { message: "Falta el destinatario" } };
  }
  if (!(input.subject ?? "").trim()) {
    return { success: false, error: { message: "Falta el asunto" } };
  }
  if (!(input.html ?? "").trim() && !(input.text ?? "").trim()) {
    return { success: false, error: { message: "Falta el cuerpo del mail" } };
  }

  const senderEmail = (input.senderEmail ?? "").trim();
  const body: Record<string, unknown> = {
    to: recipients,
    subject: input.subject,
    ...(input.html ? { htmlContent: input.html } : {}),
    ...(input.text ? { textContent: input.text } : {}),
    ...(input.replyTo ? { replyTo: { email: input.replyTo.trim() } } : {}),
    ...(senderEmail
      ? { sender: { email: senderEmail, ...(input.senderName ? { name: input.senderName } : {}) } }
      : {}),
  };

  try {
    const result = (await brevoRequest(credentials, "POST", "/smtp/email", body)) as {
      messageId?: unknown;
    };
    return {
      success: true,
      data: {
        messageId: typeof result.messageId === "string" ? result.messageId : "",
        recipients: recipients.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo enviar el mail: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function sendEmailStep(
  input: SendEmailInput
): Promise<SendEmailResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as BrevoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
sendEmailStep.maxRetries = 0;

export const _integrationType = "brevo";
