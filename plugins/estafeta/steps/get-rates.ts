import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { encaminoRequest, hasEstafetaCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { EstafetaCredentials } from "../credentials";

type Result = { success: true; raw: unknown } | { success: false; error: string };

export type GetRatesInput = StepInput & {
  zipOrigin: string; zipDestination: string; stateDestination: string;
  weightKg: string; lengthCm: string; heightCm: string; widthCm: string;
  integrationId?: string;
};

async function stepHandler(input: GetRatesInput, credentials: EstafetaCredentials): Promise<Result> {
  if (!hasEstafetaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const weight = Number(input.weightKg);
  if (!(Number.isFinite(weight) && weight > 0)) return { success: false, error: "Weight must be greater than zero" };
  try {
    const raw = await encaminoRequest(credentials, "POST", "/rate/label", {
      zip_origin: input.zipOrigin,
      zip_destination: input.zipDestination,
      state_destination: input.stateDestination,
      packages: [{
        type: "Caja",
        measurement: "cm",
        weight,
        length: Number(input.lengthCm),
        height: Number(input.heightCm),
        width: Number(input.widthCm),
      }],
    });
    return { success: true, raw };
  } catch (error) {
    return { success: false, error: `Failed to get rates: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getRatesStep(input: GetRatesInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getRatesStep.maxRetries = 0;

export const _integrationType = "estafeta";
