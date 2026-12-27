import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasKlaviyoCredentials,
  klaviyoRequest,
  normalizeEmail,
  NOT_CONFIGURED_ERROR,
  parseProfile,
  profileBody,
} from "../api";
import type { KlaviyoCredentials } from "../credentials";

type AddProfileResult =
  | { success: true; data: { id: string; email: string } }
  | { success: false; error: { message: string } };

export type AddProfileCoreInput = {
  email: string;
  firstName?: string;
  lastName?: string;
  properties?: string;
};
export type AddProfileInput = StepInput &
  AddProfileCoreInput & { integrationId?: string };

async function stepHandler(
  input: AddProfileCoreInput,
  credentials: KlaviyoCredentials
): Promise<AddProfileResult> {
  if (!hasKlaviyoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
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
    const raw = await klaviyoRequest(
      credentials,
      "POST",
      "/profiles",
      profileBody(email, input.firstName, input.lastName, properties)
    );
    const profile = parseProfile(raw);
    return { success: true, data: { id: profile.id, email: profile.email || email } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo guardar el perfil: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function addProfileStep(
  input: AddProfileInput
): Promise<AddProfileResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as KlaviyoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
addProfileStep.maxRetries = 0;

export const _integrationType = "klaviyo";
