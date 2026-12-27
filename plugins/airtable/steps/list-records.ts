import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  airtableRequest,
  hasAirtableCredentials,
  NOT_CONFIGURED_ERROR,
  parseBaseId,
  parseRecords,
  parseTableName,
  type AirtableRecord,
} from "../api";
import type { AirtableCredentials } from "../credentials";

type ListRecordsResult =
  | { success: true; data: { records: AirtableRecord[]; count: number } }
  | { success: false; error: { message: string } };

export type ListRecordsCoreInput = {
  baseId: string;
  table: string;
  filter?: string;
  view?: string;
  maxRecords?: string;
};
export type ListRecordsInput = StepInput &
  ListRecordsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListRecordsCoreInput,
  credentials: AirtableCredentials
): Promise<ListRecordsResult> {
  if (!hasAirtableCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const baseId = parseBaseId(input.baseId);
  const table = parseTableName(input.table);
  if (!(baseId && table)) {
    return {
      success: false,
      error: { message: "Faltan el ID de la base o el nombre de la tabla" },
    };
  }
  const maxRecords = Math.min(Math.max(Number(input.maxRecords) || 25, 1), 100);
  try {
    const raw = await airtableRequest(
      credentials,
      "GET",
      `/${baseId}/${encodeURIComponent(table)}`,
      {
        query: {
          maxRecords,
          filterByFormula: input.filter ?? "",
          view: input.view ?? "",
        },
      }
    );
    const records = parseRecords(raw);
    return { success: true, data: { records, count: records.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron leer los registros: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listRecordsStep(
  input: ListRecordsInput
): Promise<ListRecordsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as AirtableCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listRecordsStep.maxRetries = 0;

export const _integrationType = "airtable";
