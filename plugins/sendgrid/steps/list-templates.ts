import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasSendgridCredentials,
  NOT_CONFIGURED_ERROR,
  parseTemplates,
  sendgridRequest,
  type SendgridTemplate,
} from "../api";
import type { SendgridCredentials } from "../credentials";

type ListTemplatesResult =
  | { success: true; data: { templates: SendgridTemplate[]; count: number } }
  | { success: false; error: { message: string } };

export type ListTemplatesInput = StepInput & { integrationId?: string };

async function stepHandler(
  credentials: SendgridCredentials
): Promise<ListTemplatesResult> {
  if (!hasSendgridCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  try {
    const raw = await sendgridRequest(
      credentials,
      "GET",
      "/templates?generations=dynamic&page_size=50"
    );
    const templates = parseTemplates(raw);
    return { success: true, data: { templates, count: templates.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar las plantillas: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listTemplatesStep(
  input: ListTemplatesInput
): Promise<ListTemplatesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as SendgridCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(credentials));
}
listTemplatesStep.maxRetries = 0;

export const _integrationType = "sendgrid";
