import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  enviaRequest,
  hasEnviacomCredentials,
  NOT_CONFIGURED_ERROR,
  parseTracking,
  type EnviaTracking,
} from "../api";
import type { EnviacomCredentials } from "../credentials";

type TrackShipmentResult =
  | { success: true; data: { shipments: EnviaTracking[]; count: number } }
  | { success: false; error: { message: string } };

export type TrackShipmentCoreInput = { trackingNumbers: string };
export type TrackShipmentInput = StepInput &
  TrackShipmentCoreInput & { integrationId?: string };

async function stepHandler(
  input: TrackShipmentCoreInput,
  credentials: EnviacomCredentials
): Promise<TrackShipmentResult> {
  if (!hasEnviacomCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const numbers = (input.trackingNumbers ?? "")
    .split(/[,;\s]+/u)
    .map((value) => value.trim())
    .filter(Boolean);
  if (!numbers.length) {
    return {
      success: false,
      error: { message: "Falta el numero de rastreo" },
    };
  }

  try {
    const raw = await enviaRequest(credentials, "/ship/generaltrack/", {
      trackingNumbers: numbers,
    });
    const shipments = parseTracking(raw);
    return { success: true, data: { shipments, count: shipments.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo rastrear: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function trackShipmentStep(
  input: TrackShipmentInput
): Promise<TrackShipmentResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as EnviacomCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
trackShipmentStep.maxRetries = 0;

export const _integrationType = "enviacom";
