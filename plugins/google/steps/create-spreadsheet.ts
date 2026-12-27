import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, sheetsFetch } from "../sheets-api";
import type { GoogleCredentials } from "../credentials";

type CreateSpreadsheetResult =
  | { success: true; data: { spreadsheetId: string; spreadsheetUrl: string } }
  | { success: false; error: { message: string } };

export type CreateSpreadsheetCoreInput = { title: string; sheetName?: string };
export type CreateSpreadsheetInput = StepInput &
  CreateSpreadsheetCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateSpreadsheetCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<CreateSpreadsheetResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!input.title) {
    return { success: false, error: { message: "Falta el titulo de la planilla" } };
  }

  const result = await sheetsFetch(integrationId, credentials, "/spreadsheets", {
    method: "POST",
    body: {
      properties: { title: input.title },
      ...(input.sheetName
        ? { sheets: [{ properties: { title: input.sheetName } }] }
        : {}),
    },
  });
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as { spreadsheetId?: string; spreadsheetUrl?: string };
  return {
    success: true,
    data: {
      spreadsheetId: data.spreadsheetId ?? "",
      spreadsheetUrl: data.spreadsheetUrl ?? "",
    },
  };
}

export async function createSpreadsheetStep(
  input: CreateSpreadsheetInput
): Promise<CreateSpreadsheetResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
createSpreadsheetStep.maxRetries = 0;

export const _integrationType = "google";
