import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasMailchimpCredentials,
  mailchimpRequest,
  MEMBER_STATUSES,
  normalizeEmail,
  NOT_CONFIGURED_ERROR,
  parseMember,
} from "../api";
import type { MailchimpCredentials } from "../credentials";

type AddMemberResult =
  | { success: true; data: { id: string; email: string; status: string } }
  | { success: false; error: { message: string } };

export type AddMemberCoreInput = {
  listId: string;
  email: string;
  status?: string;
  firstName?: string;
  lastName?: string;
};
export type AddMemberInput = StepInput &
  AddMemberCoreInput & { integrationId?: string };

async function stepHandler(
  input: AddMemberCoreInput,
  credentials: MailchimpCredentials
): Promise<AddMemberResult> {
  if (!hasMailchimpCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const listId = (input.listId ?? "").trim();
  if (!listId) {
    return { success: false, error: { message: "Falta el ID de la lista" } };
  }
  const email = normalizeEmail(input.email);
  if (!email) {
    return { success: false, error: { message: "El email no es valido" } };
  }
  const status = (input.status ?? "subscribed").trim();
  if (!MEMBER_STATUSES.includes(status as (typeof MEMBER_STATUSES)[number])) {
    return {
      success: false,
      error: { message: `Estado invalido. Acepta: ${MEMBER_STATUSES.join(", ")}` },
    };
  }
  const mergeFields: Record<string, string> = {};
  if ((input.firstName ?? "").trim()) {
    mergeFields.FNAME = input.firstName as string;
  }
  if ((input.lastName ?? "").trim()) {
    mergeFields.LNAME = input.lastName as string;
  }

  try {
    const raw = await mailchimpRequest(credentials, "POST", `/lists/${listId}/members`, {
      body: {
        email_address: email,
        status,
        ...(Object.keys(mergeFields).length ? { merge_fields: mergeFields } : {}),
      },
    });
    const member = parseMember(raw);
    return {
      success: true,
      data: { id: member.id, email: member.email || email, status: member.status || status },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo guardar el contacto: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function addMemberStep(
  input: AddMemberInput
): Promise<AddMemberResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MailchimpCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
addMemberStep.maxRetries = 0;

export const _integrationType = "mailchimp";
