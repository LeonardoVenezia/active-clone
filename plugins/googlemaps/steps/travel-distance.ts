import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  DISTANCE_API,
  googlemapsGet,
  hasGooglemapsCredentials,
  NOT_CONFIGURED_ERROR,
  parseDistance,
  statusMessage,
  type DistanceResult,
} from "../api";
import type { GooglemapsCredentials } from "../credentials";

type TravelDistancePayload =
  | { success: true; data: DistanceResult }
  | { success: false; error: { message: string } };

export type TravelDistanceCoreInput = {
  origin: string;
  destination: string;
  mode?: string;
};
export type TravelDistanceInput = StepInput &
  TravelDistanceCoreInput & { integrationId?: string };

const MODES = new Set(["driving", "walking", "bicycling", "transit"]);

async function stepHandler(
  input: TravelDistanceCoreInput,
  credentials: GooglemapsCredentials
): Promise<TravelDistancePayload> {
  if (!hasGooglemapsCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const origin = (input.origin ?? "").trim();
  const destination = (input.destination ?? "").trim();
  if (!(origin && destination)) {
    return {
      success: false,
      error: { message: "Faltan el origen o el destino" },
    };
  }
  const mode = (input.mode ?? "driving").trim().toLowerCase();
  if (!MODES.has(mode)) {
    return {
      success: false,
      error: { message: "El modo tiene que ser driving, walking, bicycling o transit" },
    };
  }
  try {
    const raw = (await googlemapsGet(credentials, DISTANCE_API, {
      origins: origin,
      destinations: destination,
      mode,
      language: "es",
    })) as { status?: string };
    const message = statusMessage(String(raw?.status ?? ""));
    if (message) {
      return { success: false, error: { message } };
    }
    return { success: true, data: parseDistance(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo calcular la distancia: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function travelDistanceStep(
  input: TravelDistanceInput
): Promise<TravelDistancePayload> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GooglemapsCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
travelDistanceStep.maxRetries = 0;

export const _integrationType = "googlemaps";
