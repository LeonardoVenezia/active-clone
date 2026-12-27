import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  chunkBlocks,
  hasNotionCredentials,
  NOT_CONFIGURED_ERROR,
  notionRequest,
} from "../api";
import { parseJsonArray, parseNotionId, textToBlocks } from "../text";
import type { NotionCredentials } from "../credentials";

type AppendBlocksResult =
  | { success: true; data: { blockId: string; appended: number } }
  | { success: false; error: { message: string } };

export type AppendBlocksCoreInput = {
  blockId: string;
  text?: string;
  blocks?: string;
};
export type AppendBlocksInput = StepInput &
  AppendBlocksCoreInput & { integrationId?: string };

async function stepHandler(
  input: AppendBlocksCoreInput,
  credentials: NotionCredentials
): Promise<AppendBlocksResult> {
  if (!hasNotionCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const blockId = parseNotionId(input.blockId);
  if (!blockId) {
    return {
      success: false,
      error: { message: "Falta el ID de la pagina o del bloque" },
    };
  }

  const raw = (input.blocks ?? "").trim();
  const parsed = raw ? parseJsonArray(raw) : null;
  if (raw && !parsed) {
    return {
      success: false,
      error: { message: "Los bloques tienen que ser un array JSON valido" },
    };
  }
  const blocks = parsed ?? textToBlocks(input.text ?? "");
  if (!blocks.length) {
    return {
      success: false,
      error: { message: "No hay nada para agregar: pasa texto o bloques" },
    };
  }

  try {
    let appended = 0;
    for (const chunk of chunkBlocks(blocks)) {
      await notionRequest(credentials, "PATCH", `/blocks/${blockId}/children`, {
        children: chunk,
      });
      appended += chunk.length;
    }
    return { success: true, data: { blockId, appended } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron agregar los bloques: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function appendBlocksStep(
  input: AppendBlocksInput
): Promise<AppendBlocksResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as NotionCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
appendBlocksStep.maxRetries = 0;

export const _integrationType = "notion";
