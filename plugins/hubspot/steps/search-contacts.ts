import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasHubspotCredentials,
  hubspotRequest,
  normalizeEmail,
  NOT_CONFIGURED_ERROR,
  parseContacts,
  type HubspotContact,
} from "../api";
import type { HubspotCredentials } from "../credentials";

type SearchContactsResult =
  | { success: true; data: { contacts: HubspotContact[]; count: number } }
  | { success: false; error: { message: string } };

export type SearchContactsCoreInput = { email?: string; limit?: string };
export type SearchContactsInput = StepInput &
  SearchContactsCoreInput & { integrationId?: string };

async function stepHandler(
  input: SearchContactsCoreInput,
  credentials: HubspotCredentials
): Promise<SearchContactsResult> {
  if (!hasHubspotCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const limit = Math.min(Math.max(Number(input.limit) || 10, 1), 100);
  const email = (input.email ?? "").trim() ? normalizeEmail(input.email) : null;
  if ((input.email ?? "").trim() && !email) {
    return { success: false, error: { message: "El email de busqueda no es valido" } };
  }
  const body = {
    limit,
    ...(email
      ? {
          filterGroups: [
            { filters: [{ propertyName: "email", operator: "EQ", value: email }] },
          ],
        }
      : {}),
  };
  try {
    const raw = await hubspotRequest(
      credentials,
      "POST",
      "/crm/v3/objects/contacts/search",
      body
    );
    const contacts = parseContacts(raw);
    return { success: true, data: { contacts, count: contacts.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo buscar en HubSpot: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function searchContactsStep(
  input: SearchContactsInput
): Promise<SearchContactsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as HubspotCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
searchContactsStep.maxRetries = 0;

export const _integrationType = "hubspot";
