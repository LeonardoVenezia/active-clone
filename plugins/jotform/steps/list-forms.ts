import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasJotformCredentials,
  jotformRequest,
  NOT_CONFIGURED_ERROR,
  parseForms,
  type JotformForm,
} from "../api";
import type { JotformCredentials } from "../credentials";

type ListFormsResult =
  | { success: true; data: { forms: JotformForm[]; count: number } }
  | { success: false; error: { message: string } };

export type ListFormsInput = StepInput & { integrationId?: string };

async function stepHandler(
  credentials: JotformCredentials
): Promise<ListFormsResult> {
  if (!hasJotformCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  try {
    const raw = await jotformRequest(credentials, "/user/forms?limit=100");
    const forms = parseForms(raw);
    return { success: true, data: { forms, count: forms.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los formularios: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listFormsStep(
  input: ListFormsInput
): Promise<ListFormsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as JotformCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(credentials));
}
listFormsStep.maxRetries = 0;

export const _integrationType = "jotform";
