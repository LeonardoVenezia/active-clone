import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  eventBody,
  hasKlaviyoCredentials,
  klaviyoRequest,
  normalizeEmail,
  NOT_CONFIGURED_ERROR,
} from "../api";
import type { KlaviyoCredentials } from "../credentials";

type TrackEventResult =
  | { success: true; data: { metric: string; email: string } }
  | { success: false; error: { message: string } };

export type TrackEventCoreInput = {
  metric: string;
  email: string;
  properties?: string;
};
export type TrackEventInput = StepInput &
  TrackEventCoreInput & { integrationId?: string };

async function stepHandler(
  input: TrackEventCoreInput,
  credentials: KlaviyoCredentials
): Promise<TrackEventResult> {
  if (!hasKlaviyoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const metric = (input.metric ?? "").trim();
  if (!metric) {
    return { success: false, error: { message: "Falta el nombre del evento" } };
  }
  const email = normalizeEmail(input.email);
  if (!email) {
    return { success: false, error: { message: "El email no es valido" } };
  }
  let properties: Record<string, unknown> | null = null;
  if ((input.properties ?? "").trim()) {
    try {
      const parsed = JSON.parse(input.properties ?? "") as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { success: false, error: { message: "Las propiedades tienen que ser un objeto JSON" } };
      }
      properties = parsed as Record<string, unknown>;
    } catch {
      return { success: false, error: { message: "Las propiedades no son un JSON valido" } };
    }
  }

  try {
    await klaviyoRequest(credentials, "POST", "/events", eventBody(metric, email, properties));
    return { success: true, data: { metric, email } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo registrar el evento: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function trackEventStep(
  input: TrackEventInput
): Promise<TrackEventResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as KlaviyoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
trackEventStep.maxRetries = 0;

export const _integrationType = "klaviyo";
