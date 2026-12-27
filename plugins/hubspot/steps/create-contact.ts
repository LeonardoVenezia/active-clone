import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  contactBody,
  hasHubspotCredentials,
  hubspotRequest,
  normalizeEmail,
  NOT_CONFIGURED_ERROR,
  parseContact,
} from "../api";
import type { HubspotCredentials } from "../credentials";

type CreateContactResult =
  | { success: true; data: { id: string; email: string } }
  | { success: false; error: { message: string } };

export type CreateContactCoreInput = {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
};
export type CreateContactInput = StepInput &
  CreateContactCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateContactCoreInput,
  credentials: HubspotCredentials
): Promise<CreateContactResult> {
  if (!hasHubspotCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const email = normalizeEmail(input.email);
  if (!email) {
    return { success: false, error: { message: "El email no es valido" } };
  }
  try {
    const raw = await hubspotRequest(credentials, "POST", "/crm/v3/objects/contacts", contactBody({
      email,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
    }));
    const contact = parseContact(raw);
    return { success: true, data: { id: contact.id, email: contact.email || email } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear el contacto: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createContactStep(
  input: CreateContactInput
): Promise<CreateContactResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as HubspotCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createContactStep.maxRetries = 0;

export const _integrationType = "hubspot";
