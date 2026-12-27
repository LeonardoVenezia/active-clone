import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasMailchimpCredentials,
  mailchimpRequest,
  NOT_CONFIGURED_ERROR,
  parseMembers,
  type MailchimpMember,
} from "../api";
import type { MailchimpCredentials } from "../credentials";

type ListMembersResult =
  | { success: true; data: { members: MailchimpMember[]; count: number } }
  | { success: false; error: { message: string } };

export type ListMembersCoreInput = { listId: string; count?: string; status?: string };
export type ListMembersInput = StepInput &
  ListMembersCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListMembersCoreInput,
  credentials: MailchimpCredentials
): Promise<ListMembersResult> {
  if (!hasMailchimpCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const listId = (input.listId ?? "").trim();
  if (!listId) {
    return { success: false, error: { message: "Falta el ID de la lista" } };
  }
  const count = Math.min(Math.max(Number(input.count) || 25, 1), 1000);
  try {
    const raw = await mailchimpRequest(credentials, "GET", `/lists/${listId}/members`, {
      query: { count, status: input.status ?? "" },
    });
    const members = parseMembers(raw);
    return { success: true, data: { members, count: members.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los contactos: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listMembersStep(
  input: ListMembersInput
): Promise<ListMembersResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MailchimpCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listMembersStep.maxRetries = 0;

export const _integrationType = "mailchimp";
