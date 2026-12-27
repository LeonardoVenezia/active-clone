import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { deeplRequest, hasDeeplCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { DeeplCredentials } from "../credentials";

type GetUsageResult =
  | { success: true; data: { used: number; limit: number } }
  | { success: false; error: { message: string } };

export type GetUsageInput = StepInput & { integrationId?: string };

async function stepHandler(credentials: DeeplCredentials): Promise<GetUsageResult> {
  if (!hasDeeplCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  try {
    const raw = (await deeplRequest(credentials, "GET", "/usage")) as {
      character_count?: unknown;
      character_limit?: unknown;
    };
    return {
      success: true,
      data: {
        used: Number(raw.character_count) || 0,
        limit: Number(raw.character_limit) || 0,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer el consumo: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getUsageStep(input: GetUsageInput): Promise<GetUsageResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as DeeplCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(credentials));
}
getUsageStep.maxRetries = 0;

export const _integrationType = "deepl";
