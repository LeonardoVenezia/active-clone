import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasSendgridCredentials,
  mailBody,
  normalizeEmail,
  NOT_CONFIGURED_ERROR,
  parseRecipients,
  sendgridRequest,
} from "../api";
import type { SendgridCredentials } from "../credentials";

type SendEmailResult =
  | { success: true; data: { recipients: number; templateId: string } }
  | { success: false; error: { message: string } };

export type SendEmailCoreInput = {
  to: string;
  fromEmail: string;
  fromName?: string;
  subject?: string;
  text?: string;
  templateId?: string;
  templateData?: string;
};
export type SendEmailInput = StepInput &
  SendEmailCoreInput & { integrationId?: string };

async function stepHandler(
  input: SendEmailCoreInput,
  credentials: SendgridCredentials
): Promise<SendEmailResult> {
  if (!hasSendgridCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const to = parseRecipients(input.to);
  if (!to.length) {
    return { success: false, error: { message: "Falta el destinatario" } };
  }
  const fromEmail = normalizeEmail(input.fromEmail);
  if (!fromEmail) {
    return { success: false, error: { message: "El remitente no es un email valido" } };
  }
  const templateId = (input.templateId ?? "").trim();
  if (!templateId && !(input.text ?? "").trim()) {
    return {
      success: false,
      error: { message: "Pasa una plantilla o el texto del mail" },
    };
  }
  if (!templateId && !(input.subject ?? "").trim()) {
    return { success: false, error: { message: "Falta el asunto" } };
  }

  let templateData: Record<string, unknown> | null = null;
  if ((input.templateData ?? "").trim()) {
    try {
      const parsed = JSON.parse(input.templateData ?? "") as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { success: false, error: { message: "Los datos de la plantilla tienen que ser un objeto JSON" } };
      }
      templateData = parsed as Record<string, unknown>;
    } catch {
      return { success: false, error: { message: "Los datos de la plantilla no son un JSON valido" } };
    }
  }

  try {
    await sendgridRequest(
      credentials,
      "POST",
      "/mail/send",
      mailBody({
        to,
        from: {
          email: fromEmail,
          ...((input.fromName ?? "").trim() ? { name: input.fromName as string } : {}),
        },
        subject: input.subject,
        text: input.text,
        templateId: templateId || undefined,
        templateData,
      })
    );
    return { success: true, data: { recipients: to.length, templateId } };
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
    ? ((await fetchCredentials(input.integrationId)) as SendgridCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
sendEmailStep.maxRetries = 0;

export const _integrationType = "sendgrid";
