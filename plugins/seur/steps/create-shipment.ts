import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasSeurCredentials, NOT_CONFIGURED_ERROR, seurRequest } from "../api";
import type { SeurCredentials } from "../credentials";

// Section 3.6 of the manual documents the shipments service; the body goes in as JSON.
type Result = { success: true; raw: unknown } | { success: false; error: string };

export type CreateShipmentInput = StepInput & { payload: string; integrationId?: string };

async function stepHandler(input: CreateShipmentInput, credentials: SeurCredentials): Promise<Result> {
  if (!hasSeurCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  let body: unknown;
  try {
    body = JSON.parse(input.payload || "{}");
  } catch {
    return { success: false, error: "Payload must be valid JSON" };
  }
  try {
    const raw = await seurRequest(credentials, "POST", "/pic/v1/shipments", body);
    return { success: true, raw };
  } catch (error) {
    return { success: false, error: `Failed to create the shipment: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function createShipmentStep(input: CreateShipmentInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
createShipmentStep.maxRetries = 0;

export const _integrationType = "seur";
