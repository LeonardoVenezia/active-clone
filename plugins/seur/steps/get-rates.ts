import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasSeurCredentials, NOT_CONFIGURED_ERROR, seurRequest } from "../api";
import type { SeurCredentials } from "../credentials";

// The manual documents the endpoint and its purpose; the exact valuation body is
// in section 3.3, so the step sends the JSON the flow provides instead of guessing fields.
type Result = { success: true; raw: unknown } | { success: false; error: string };

export type GetRatesInput = StepInput & { payload: string; integrationId?: string };

async function stepHandler(input: GetRatesInput, credentials: SeurCredentials): Promise<Result> {
  if (!hasSeurCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  let body: unknown;
  try {
    body = JSON.parse(input.payload || "{}");
  } catch {
    return { success: false, error: "Payload must be valid JSON" };
  }
  try {
    const raw = await seurRequest(credentials, "POST", "/pic/v1/valuate", body);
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

export const _integrationType = "seur";
