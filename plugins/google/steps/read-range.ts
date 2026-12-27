import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, sheetsFetch } from "../sheets-api";
import type { GoogleCredentials } from "../credentials";

type ReadRangeResult =
  | { success: true; data: { values: string[][]; rows: number } }
  | { success: false; error: { message: string } };

export type ReadRangeCoreInput = { spreadsheetId: string; range: string };
export type ReadRangeInput = StepInput &
  ReadRangeCoreInput & { integrationId?: string };

async function stepHandler(
  input: ReadRangeCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<ReadRangeResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!(input.spreadsheetId && input.range)) {
    return {
      success: false,
      error: { message: "Faltan el ID de la planilla o el rango" },
    };
  }

  const result = await sheetsFetch(
    integrationId,
    credentials,
    `/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${encodeURIComponent(input.range)}?majorDimension=ROWS`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as { values?: string[][] };
  const values = (data.values ?? []).map((row) => row.map((cell) => String(cell ?? "")));
  return { success: true, data: { values, rows: values.length } };
}

export async function readRangeStep(
  input: ReadRangeInput
): Promise<ReadRangeResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
readRangeStep.maxRetries = 0;

export const _integrationType = "google";
