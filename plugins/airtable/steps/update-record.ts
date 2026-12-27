import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  airtableRequest,
  hasAirtableCredentials,
  NOT_CONFIGURED_ERROR,
  parseBaseId,
  parseFields,
  parseRecord,
  parseTableName,
} from "../api";
import type { AirtableCredentials } from "../credentials";

type UpdateRecordResult =
  | { success: true; data: { id: string; fields: Record<string, unknown> } }
  | { success: false; error: { message: string } };

export type UpdateRecordCoreInput = {
  baseId: string;
  table: string;
  recordId: string;
  fields: string;
};
export type UpdateRecordInput = StepInput &
  UpdateRecordCoreInput & { integrationId?: string };

async function stepHandler(
  input: UpdateRecordCoreInput,
  credentials: AirtableCredentials
): Promise<UpdateRecordResult> {
  if (!hasAirtableCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const baseId = parseBaseId(input.baseId);
  const table = parseTableName(input.table);
  const recordId = (input.recordId ?? "").trim();
  if (!(baseId && table && recordId)) {
    return {
      success: false,
      error: { message: "Faltan la base, la tabla o el ID del registro" },
    };
  }
  const fields = parseFields(input.fields);
  if (!fields || !Object.keys(fields).length) {
    return {
      success: false,
      error: { message: "Los campos tienen que ser un objeto JSON con al menos una clave" },
    };
  }
  try {
    const raw = await airtableRequest(
      credentials,
      "PATCH",
      `/${baseId}/${encodeURIComponent(table)}/${encodeURIComponent(recordId)}`,
      { body: { fields, typecast: true } }
    );
    const record = parseRecord(raw);
    return { success: true, data: { id: record.id, fields: record.fields } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo actualizar el registro: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function updateRecordStep(
  input: UpdateRecordInput
): Promise<UpdateRecordResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as AirtableCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateRecordStep.maxRetries = 0;

export const _integrationType = "airtable";
