import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { CulqiCredentials } from "../credentials";
import {
  CULQI_API_URL,
  type ChargeResult,
  NOT_CONFIGURED_ERROR,
  buildHeaders,
  parseCharge,
  readCulqiError,
} from "./shared";

type GetChargeResult =
  | ({ success: true } & ChargeResult)
  | { success: false; error: string };

export type GetChargeInput = StepInput & {
  chargeId: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetChargeInput,
  credentials: CulqiCredentials
): Promise<GetChargeResult> {
  const privateKey = credentials.CULQI_PRIVATE_KEY;
  if (!privateKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const chargeId = input.chargeId?.toString().trim();
  if (!chargeId) {
    return { success: false, error: "The charge id is required" };
  }

  try {
    const response = await fetch(
      `${CULQI_API_URL}/charges/${encodeURIComponent(chargeId)}`,
      { method: "GET", headers: buildHeaders(privateKey) }
    );

    if (!response.ok) {
      return {
        success: false,
        error: await readCulqiError(response, "Failed to read the Culqi charge"),
      };
    }

    return { success: true, ...parseCharge(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to read the Culqi charge: ${message}` };
  }
}

export async function getChargeStep(
  input: GetChargeInput
): Promise<GetChargeResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getChargeStep.maxRetries = 0;

export const _integrationType = "culqi";
