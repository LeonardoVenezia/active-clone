import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  chunkTexts,
  deeplRequest,
  hasDeeplCredentials,
  normalizeLang,
  NOT_CONFIGURED_ERROR,
  parseTranslations,
} from "../api";
import type { DeeplCredentials } from "../credentials";

type TranslateTextResult =
  | { success: true; data: { text: string; detectedSource: string; characters: number } }
  | { success: false; error: { message: string } };

export type TranslateTextCoreInput = {
  text: string;
  targetLang: string;
  sourceLang?: string;
};
export type TranslateTextInput = StepInput &
  TranslateTextCoreInput & { integrationId?: string };

async function stepHandler(
  input: TranslateTextCoreInput,
  credentials: DeeplCredentials
): Promise<TranslateTextResult> {
  if (!hasDeeplCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const text = input.text ?? "";
  if (!text.trim()) {
    return { success: false, error: { message: "Falta el texto a traducir" } };
  }
  const targetLang = normalizeLang(input.targetLang);
  if (!targetLang) {
    return {
      success: false,
      error: { message: "El idioma destino tiene que ser un codigo como ES, EN o PT-BR" },
    };
  }
  const sourceLang = (input.sourceLang ?? "").trim() ? normalizeLang(input.sourceLang) : null;
  if ((input.sourceLang ?? "").trim() && !sourceLang) {
    return {
      success: false,
      error: { message: "El idioma de origen no es un codigo valido" },
    };
  }

  try {
    // DeepL acepta hasta 50 textos por request; un texto largo va solo.
    const parts = text.length > 4000 ? [text] : [text];
    const translated: string[] = [];
    let detected = "";
    for (const chunk of chunkTexts(parts)) {
      const raw = await deeplRequest(credentials, "POST", "/translate", {
        text: chunk,
        target_lang: targetLang,
        ...(sourceLang ? { source_lang: sourceLang } : {}),
      });
      const results = parseTranslations(raw);
      for (const item of results) {
        translated.push(item.text);
        detected = detected || item.detectedSource;
      }
    }
    return {
      success: true,
      data: {
        text: translated.join("\n"),
        detectedSource: detected,
        characters: text.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo traducir: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function translateTextStep(
  input: TranslateTextInput
): Promise<TranslateTextResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as DeeplCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
translateTextStep.maxRetries = 0;

export const _integrationType = "deepl";
