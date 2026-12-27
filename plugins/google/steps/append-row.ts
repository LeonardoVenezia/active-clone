import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, parseValues, sheetsFetch } from "../sheets-api";
import type { GoogleCredentials } from "../credentials";

type AppendRowResult =
  | { success: true; data: { updatedRange: string; updatedRows: number } }
  | { success: false; error: { message: string } };

export type AppendRowCoreInput = {
  spreadsheetId: string;
  range: string;
  values: string;
};
export type AppendRowInput = StepInput &
  AppendRowCoreInput & { integrationId?: string };

async function stepHandler(
  input: AppendRowCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<AppendRowResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  const rows = parseValues(input.values);
  if (!(input.spreadsheetId && input.range)) {
    return {
      success: false,
      error: { message: "Faltan el ID de la planilla o el rango" },
    };
  }
  if (!rows) {
    return {
      success: false,
      error: {
        message:
          'Los valores tienen que ser una lista de filas en JSON, por ejemplo [["Ana", 30]]',
      },
    };
  }

  const result = await sheetsFetch(
    integrationId,
    credentials,
    `/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${encodeURIComponent(input.range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method: "POST", body: { majorDimension: "ROWS", values: rows } }
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    updates?: { updatedRange?: string; updatedRows?: number };
  };
  return {
    success: true,
    data: {
      updatedRange: data.updates?.updatedRange ?? "",
      updatedRows: data.updates?.updatedRows ?? rows.length,
    },
  };
}

export async function appendRowStep(
  input: AppendRowInput
): Promise<AppendRowResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
appendRowStep.maxRetries = 0;

export const _integrationType = "google";
