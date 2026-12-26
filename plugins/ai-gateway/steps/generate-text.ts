import "server-only";

import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createGateway, generateObject, generateText } from "ai";
import { z } from "zod";
import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { getErrorMessageAsync } from "@/lib/utils";
import type { AiGatewayCredentials } from "../credentials";

type SchemaField = {
  name: string;
  type: string;
};

type GenerateTextResult =
  | { success: true; text: string }
  | { success: true; object: Record<string, unknown> }
  | { success: false; error: string };

export type GenerateTextCoreInput = {
  aiProvider?: string;
  aiModel?: string;
  aiPrompt?: string;
  aiFormat?: string;
  aiSchema?: string;
};

export type GenerateTextInput = StepInput &
  GenerateTextCoreInput & {
    integrationId?: string;
  };

export const DEFAULT_GATEWAY_MODEL = "meta/llama-4-scout";
/** Modelo de Gemini por defecto: el mismo que usa el chat del proyecto. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
/** DeepSeek, servido por el mismo endpoint compatible con OpenAI que usa el chat del proyecto. */
export const DEEPSEEK_BASE_URL = "https://api.refuseless.com/v1";
export const DEFAULT_DEEPSEEK_MODEL = "deepseek-v4.1-flash-fast";

type Provider = "gateway" | "gemini" | "deepseek";

function providerOf(input: GenerateTextCoreInput): Provider {
  if (input.aiProvider === "gemini") {
    return "gemini";
  }
  if (input.aiProvider === "deepseek") {
    return "deepseek";
  }
  return "gateway";
}

/**
 * Gets the full model string in provider/model format (AI Gateway).
 */
function getModelString(modelId: string): string {
  if (modelId.includes("/")) {
    return modelId;
  }

  if (modelId.startsWith("claude-")) {
    return `anthropic/${modelId}`;
  }
  if (modelId.startsWith("gpt-") || modelId.startsWith("o1-")) {
    return `openai/${modelId}`;
  }
  return `openai/${modelId}`;
}

/**
 * Nombre del modelo para la API de Gemini. Acepta el id del catálogo
 * ("google/gemini-2.5-flash") y el nombre pelado ("gemini-2.5-flash").
 */
export function getGeminiModelId(modelId: string | undefined): string {
  const raw = (modelId ?? "").trim();
  if (!raw) {
    return DEFAULT_GEMINI_MODEL;
  }
  const withoutPrefix = raw.startsWith("google/") ? raw.slice("google/".length) : raw;
  // Un modelo que no es de Google no tiene sentido contra Gemini: se usa el default.
  if (!withoutPrefix.startsWith("gemini")) {
    return DEFAULT_GEMINI_MODEL;
  }
  return withoutPrefix;
}

/**
 * Builds a Zod schema from a field definition array
 */
function buildZodSchema(
  fields: SchemaField[]
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const schemaShape: Record<string, z.ZodTypeAny> = {};

  for (const field of fields) {
    if (field.type === "string") {
      schemaShape[field.name] = z.string();
    } else if (field.type === "number") {
      schemaShape[field.name] = z.number();
    } else if (field.type === "boolean") {
      schemaShape[field.name] = z.boolean();
    }
  }

  return z.object(schemaShape);
}

function parseSchema(raw: string): SchemaField[] {
  const parsed = JSON.parse(raw) as SchemaField[];
  if (!Array.isArray(parsed)) {
    throw new Error("El esquema debe ser una lista de campos");
  }
  return parsed;
}

/**
 * Core logic - portable between app and export
 */
async function stepHandler(
  input: GenerateTextCoreInput,
  credentials: AiGatewayCredentials
): Promise<GenerateTextResult> {
  const provider = providerOf(input);

  // Gemini usa la clave del proyecto (la misma del chat) o, si la empresa cargó
  // una propia en la conexión de AI Gateway, la de la conexión.
  const geminiKey = credentials.GEMINI_API_KEY || process.env.GEMINI_API_KEY;
  const gatewayKey = credentials.AI_GATEWAY_API_KEY;
  const deepseekKey = credentials.DEEPSEEK_API_KEY || process.env.REFUSELESS_API_KEY;

  if (provider === "gemini" && !geminiKey) {
    return {
      success: false,
      error:
        "Falta la clave de Gemini: cargala en GEMINI_API_KEY del proyecto o en la conexión de AI Gateway.",
    };
  }
  if (provider === "deepseek" && !deepseekKey) {
    return {
      success: false,
      error:
        "Falta la clave de DeepSeek: cargala en DEEPSEEK_API_KEY de la conexión o en REFUSELESS_API_KEY del proyecto.",
    };
  }
  if (provider === "gateway" && !gatewayKey) {
    return {
      success: false,
      error:
        "AI_GATEWAY_API_KEY is not configured. Please add it in Project Integrations.",
    };
  }

  const promptText = input.aiPrompt || "";

  if (!promptText || promptText.trim() === "") {
    return {
      success: false,
      error: "Prompt is required for text generation",
    };
  }

  try {
    const wantsObject = input.aiFormat === "object" && !!input.aiSchema;

    if (provider === "gemini") {
      const google = createGoogleGenerativeAI({ apiKey: geminiKey });
      const model = google(getGeminiModelId(input.aiModel));

      if (wantsObject) {
        const schema = parseSchema(input.aiSchema as string);
        const { object } = await generateObject({
          model,
          prompt: promptText,
          schema: buildZodSchema(schema),
        });
        return { success: true, object };
      }

      const { text } = await generateText({ model, prompt: promptText });
      return { success: true, text };
    }

    if (provider === "deepseek") {
      const deepseek = createOpenAICompatible({
        apiKey: deepseekKey,
        baseURL: DEEPSEEK_BASE_URL,
        name: "deepseek",
      });
      const model = deepseek(input.aiModel || DEFAULT_DEEPSEEK_MODEL);

      if (wantsObject) {
        const schema = parseSchema(input.aiSchema as string);
        const { object } = await generateObject({
          model,
          prompt: promptText,
          schema: buildZodSchema(schema),
        });
        return { success: true, object };
      }

      const { text } = await generateText({ model, prompt: promptText });
      return { success: true, text };
    }

    const gateway = createGateway({
      apiKey: gatewayKey,
    });

    if (wantsObject) {
      const schema = parseSchema(input.aiSchema as string);
      const { object } = await generateObject({
        model: gateway(getModelString(input.aiModel || DEFAULT_GATEWAY_MODEL)),
        prompt: promptText,
        schema: buildZodSchema(schema),
      });
      return { success: true, object };
    }

    const { text } = await generateText({
      model: gateway(getModelString(input.aiModel || DEFAULT_GATEWAY_MODEL)),
      prompt: promptText,
    });

    return { success: true, text };
  } catch (error) {
    const message = await getErrorMessageAsync(error);
    return {
      success: false,
      error: `Text generation failed: ${message}`,
    };
  }
}

/**
 * App entry point - fetches credentials and wraps with logging
 */
export async function generateTextStep(
  input: GenerateTextInput
): Promise<GenerateTextResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
generateTextStep.maxRetries = 0;

export const _integrationType = "ai-gateway";
