import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR } from "../graph-api";

type WriteRangeResult =
  | { success: true; data: { updatedRows: number; updatedRange: string } }
  | { success: false; error: { message: string } };

export type WriteRangeCoreInput = {
  itemId: string;
  sheet: string;
  range: string;
  values: string;
};

export type WriteRangeInput = StepInput &
  WriteRangeCoreInput & { integrationId?: string };

function parseRows(raw: string | undefined): unknown[][] | null {
  if (!raw?.trim()) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }
    return parsed.map((row) => (Array.isArray(row) ? row : [row]));
  } catch {
    return null;
  }
}

async function stepHandler(
  input: WriteRangeCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<WriteRangeResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  const rows = parseRows(input.values);
  if (!rows) {
    return {
      success: false,
      error: { message: "Los valores van en JSON, por ejemplo [[\"Ana\", 30]]" },
    };
  }

  const result = await graphFetch(
    integrationId,
    credentials,
    `/me/drive/items/${encodeURIComponent(input.itemId)}/workbook/worksheets/${encodeURIComponent(input.sheet)}/range(address='${encodeURIComponent(input.range)}')`,
    { method: "PATCH", body: { values: rows } }
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as { address?: string };
  return {
    success: true,
    data: { updatedRows: rows.length, updatedRange: data.address ?? input.range },
  };
}

export async function writeRangeStep(
  input: WriteRangeInput
): Promise<WriteRangeResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
writeRangeStep.maxRetries = 0;

export const _integrationType = "microsoft";
