import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  elevenlabsRequest,
  hasElevenlabsCredentials,
  NOT_CONFIGURED_ERROR,
  parseVoices,
  type ElevenlabsVoice,
} from "../api";
import type { ElevenlabsCredentials } from "../credentials";

type ListVoicesResult =
  | { success: true; data: { voices: ElevenlabsVoice[]; count: number } }
  | { success: false; error: { message: string } };

export type ListVoicesInput = StepInput & { integrationId?: string };

async function stepHandler(
  credentials: ElevenlabsCredentials
): Promise<ListVoicesResult> {
  if (!hasElevenlabsCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  try {
    const response = await elevenlabsRequest(credentials, "GET", "/voices");
    const voices = parseVoices(await response.json());
    return { success: true, data: { voices, count: voices.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar las voces: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listVoicesStep(
  input: ListVoicesInput
): Promise<ListVoicesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as ElevenlabsCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(credentials));
}
listVoicesStep.maxRetries = 0;

export const _integrationType = "elevenlabs";
