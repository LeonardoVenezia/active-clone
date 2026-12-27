import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  bytesToBase64,
  DEFAULT_MODEL,
  elevenlabsRequest,
  hasElevenlabsCredentials,
  NOT_CONFIGURED_ERROR,
  splitText,
} from "../api";
import type { ElevenlabsCredentials } from "../credentials";

type TextToSpeechResult =
  | {
      success: true;
      data: { audioBase64: string; mimeType: string; characters: number; parts: number };
    }
  | { success: false; error: { message: string } };

export type TextToSpeechCoreInput = {
  text: string;
  voiceId: string;
  modelId?: string;
};
export type TextToSpeechInput = StepInput &
  TextToSpeechCoreInput & { integrationId?: string };

async function stepHandler(
  input: TextToSpeechCoreInput,
  credentials: ElevenlabsCredentials
): Promise<TextToSpeechResult> {
  if (!hasElevenlabsCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const voiceId = (input.voiceId ?? "").trim();
  if (!voiceId) {
    return { success: false, error: { message: "Falta el ID de la voz" } };
  }
  const parts = splitText(input.text);
  if (!parts.length) {
    return { success: false, error: { message: "Falta el texto a leer" } };
  }
  if (parts.length > 1) {
    return {
      success: false,
      error: {
        message:
          "El texto pasa el maximo de 5000 caracteres por pedido. Mandalo en partes.",
      },
    };
  }

  try {
    const response = await elevenlabsRequest(
      credentials,
      "POST",
      `/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      { text: parts[0], model_id: (input.modelId ?? "").trim() || DEFAULT_MODEL }
    );
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer) as Uint8Array<ArrayBuffer>;
    return {
      success: true,
      data: {
        audioBase64: bytesToBase64(bytes),
        mimeType: response.headers.get("content-type") ?? "audio/mpeg",
        characters: parts[0].length,
        parts: parts.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo generar el audio: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function textToSpeechStep(
  input: TextToSpeechInput
): Promise<TextToSpeechResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as ElevenlabsCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
textToSpeechStep.maxRetries = 0;

export const _integrationType = "elevenlabs";
