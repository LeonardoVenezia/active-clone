import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, sheetsFetch } from "../sheets-api";
import type { GoogleCredentials } from "../credentials";

type Sheet = { sheetId: number; title: string; rowCount: number; columnCount: number };

type ListSheetsResult =
  | { success: true; data: { sheets: Sheet[]; count: number } }
  | { success: false; error: { message: string } };

export type ListSheetsCoreInput = { spreadsheetId: string };
export type ListSheetsInput = StepInput &
  ListSheetsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListSheetsCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<ListSheetsResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!input.spreadsheetId) {
    return { success: false, error: { message: "Falta el ID de la planilla" } };
  }

  const result = await sheetsFetch(
    integrationId,
    credentials,
    `/spreadsheets/${encodeURIComponent(input.spreadsheetId)}?fields=sheets.properties`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  };
  const sheets = (data.sheets ?? []).map((sheet) => ({
    sheetId: sheet.properties?.sheetId ?? 0,
    title: sheet.properties?.title ?? "",
    rowCount: sheet.properties?.gridProperties?.rowCount ?? 0,
    columnCount: sheet.properties?.gridProperties?.columnCount ?? 0,
  }));
  return { success: true, data: { sheets, count: sheets.length } };
}

export async function listSheetsStep(
  input: ListSheetsInput
): Promise<ListSheetsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
listSheetsStep.maxRetries = 0;

export const _integrationType = "google";
