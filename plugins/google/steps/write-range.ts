import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, parseValues, sheetsFetch } from "../sheets-api";
import type { GoogleCredentials } from "../credentials";

type WriteRangeResult =
  | { success: true; data: { updatedRange: string; updatedRows: number } }
  | { success: false; error: { message: string } };

export type WriteRangeCoreInput = {
  spreadsheetId: string;
  range: string;
  values: string;
};
export type WriteRangeInput = StepInput &
  WriteRangeCoreInput & { integrationId?: string };

async function stepHandler(
  input: WriteRangeCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<WriteRangeResult> {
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
    `/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${encodeURIComponent(input.range)}?valueInputOption=USER_ENTERED`,
    { method: "PUT", body: { range: input.range, majorDimension: "ROWS", values: rows } }
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as { updatedRange?: string; updatedRows?: number };
  return {
    success: true,
    data: {
      updatedRange: data.updatedRange ?? "",
      updatedRows: data.updatedRows ?? rows.length,
    },
  };
}

export async function writeRangeStep(
  input: WriteRangeInput
): Promise<WriteRangeResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
writeRangeStep.maxRetries = 0;

export const _integrationType = "google";
