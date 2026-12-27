import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasTwilioCredentials,
  normalizePhone,
  NOT_CONFIGURED_ERROR,
  parseMessage,
  twilioRequest,
  withChannel,
} from "../api";
import type { TwilioCredentials } from "../credentials";

type SendMessageResult =
  | { success: true; data: { sid: string; status: string; to: string } }
  | { success: false; error: { message: string } };

export type SendMessageCoreInput = {
  to: string;
  from: string;
  body: string;
  channel?: string;
  mediaUrl?: string;
};
export type SendMessageInput = StepInput &
  SendMessageCoreInput & { integrationId?: string };

async function stepHandler(
  input: SendMessageCoreInput,
  credentials: TwilioCredentials
): Promise<SendMessageResult> {
  if (!hasTwilioCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const to = normalizePhone(input.to);
  const from = normalizePhone(input.from);
  if (!to) {
    return {
      success: false,
      error: { message: "El telefono destino tiene que ir con codigo de pais" },
    };
  }
  if (!from) {
    return {
      success: false,
      error: { message: "El numero de origen de Twilio tiene que ir con codigo de pais" },
    };
  }
  if (!(input.body ?? "").trim() && !(input.mediaUrl ?? "").trim()) {
    return { success: false, error: { message: "Falta el texto del mensaje" } };
  }

  const form: Record<string, string> = {
    To: withChannel(to, input.channel),
    From: withChannel(from, input.channel),
    Body: input.body ?? "",
  };
  const mediaUrl = (input.mediaUrl ?? "").trim();
  if (mediaUrl) {
    form.MediaUrl = mediaUrl;
  }

  try {
    const raw = await twilioRequest(credentials, "POST", "/Messages.json", form);
    const message = parseMessage(raw);
    return {
      success: true,
      data: { sid: message.sid, status: message.status, to: message.to },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo mandar el mensaje: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function sendMessageStep(
  input: SendMessageInput
): Promise<SendMessageResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as TwilioCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
sendMessageStep.maxRetries = 0;

export const _integrationType = "twilio";
