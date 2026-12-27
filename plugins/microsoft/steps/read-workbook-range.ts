import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR } from "../graph-api";

type ReadRangeResult =
  | { success: true; data: { values: string[][]; rows: number } }
  | { success: false; error: { message: string } };

export type ReadRangeCoreInput = {
  itemId: string;
  sheet: string;
  range: string;
};

export type ReadRangeInput = StepInput &
  ReadRangeCoreInput & { integrationId?: string };

async function stepHandler(
  input: ReadRangeCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<ReadRangeResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!(input.itemId && input.sheet && input.range)) {
    return {
      success: false,
      error: { message: "Faltan el archivo, la hoja o el rango" },
    };
  }

  const result = await graphFetch(
    integrationId,
    credentials,
    `/me/drive/items/${encodeURIComponent(input.itemId)}/workbook/worksheets/${encodeURIComponent(input.sheet)}/range(address='${encodeURIComponent(input.range)}')`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as { values?: unknown[][] };
  const values = (data.values ?? []).map((row) =>
    row.map((cell) => String(cell ?? ""))
  );
  return { success: true, data: { values, rows: values.length } };
}

export async function readRangeStep(
  input: ReadRangeInput
): Promise<ReadRangeResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
readRangeStep.maxRetries = 0;

export const _integrationType = "microsoft";
