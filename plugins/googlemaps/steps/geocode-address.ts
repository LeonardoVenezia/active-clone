import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  GEOCODE_API,
  googlemapsGet,
  hasGooglemapsCredentials,
  NOT_CONFIGURED_ERROR,
  parseGeocode,
  statusMessage,
  type GeocodeResult,
} from "../api";
import type { GooglemapsCredentials } from "../credentials";

type GeocodeResultPayload =
  | { success: true; data: GeocodeResult }
  | { success: false; error: { message: string } };

export type GeocodeCoreInput = { address: string; country?: string };
export type GeocodeInput = StepInput &
  GeocodeCoreInput & { integrationId?: string };

async function stepHandler(
  input: GeocodeCoreInput,
  credentials: GooglemapsCredentials
): Promise<GeocodeResultPayload> {
  if (!hasGooglemapsCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const address = (input.address ?? "").trim();
  if (!address) {
    return { success: false, error: { message: "Falta la direccion" } };
  }
  try {
    const raw = (await googlemapsGet(credentials, GEOCODE_API, {
      address,
      region: (input.country ?? "").trim().toLowerCase(),
      language: "es",
    })) as { status?: string };
    const message = statusMessage(String(raw?.status ?? ""));
    if (message) {
      return { success: false, error: { message } };
    }
    return { success: true, data: parseGeocode(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo ubicar la direccion: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function geocodeAddressStep(
  input: GeocodeInput
): Promise<GeocodeResultPayload> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GooglemapsCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
geocodeAddressStep.maxRetries = 0;

export const _integrationType = "googlemaps";
