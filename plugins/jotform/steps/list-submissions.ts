import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasJotformCredentials,
  jotformRequest,
  NOT_CONFIGURED_ERROR,
  parseSubmissions,
  type JotformSubmission,
} from "../api";
import type { JotformCredentials } from "../credentials";

type ListSubmissionsResult =
  | { success: true; data: { submissions: JotformSubmission[]; count: number } }
  | { success: false; error: { message: string } };

export type ListSubmissionsCoreInput = { formId: string; limit?: string };
export type ListSubmissionsInput = StepInput &
  ListSubmissionsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListSubmissionsCoreInput,
  credentials: JotformCredentials
): Promise<ListSubmissionsResult> {
  if (!hasJotformCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const formId = (input.formId ?? "").trim();
  if (!/^\d{6,}$/u.test(formId)) {
    return {
      success: false,
      error: { message: "El ID del formulario son solo numeros" },
    };
  }
  const limit = Math.min(Math.max(Number(input.limit) || 20, 1), 1000);
  try {
    const raw = await jotformRequest(
      credentials,
      `/form/${formId}/submissions?limit=${limit}`
    );
    const submissions = parseSubmissions(raw);
    return { success: true, data: { submissions, count: submissions.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron leer los envios: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listSubmissionsStep(
  input: ListSubmissionsInput
): Promise<ListSubmissionsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as JotformCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listSubmissionsStep.maxRetries = 0;

export const _integrationType = "jotform";
