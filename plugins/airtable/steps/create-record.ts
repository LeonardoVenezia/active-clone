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

type CreateRecordResult =
  | { success: true; data: { id: string; createdTime: string } }
  | { success: false; error: { message: string } };

export type CreateRecordCoreInput = {
  baseId: string;
  table: string;
  fields: string;
};
export type CreateRecordInput = StepInput &
  CreateRecordCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateRecordCoreInput,
  credentials: AirtableCredentials
): Promise<CreateRecordResult> {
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
      "POST",
      `/${baseId}/${encodeURIComponent(table)}`,
      { body: { fields, typecast: true } }
    );
    const record = parseRecord(raw);
    return { success: true, data: { id: record.id, createdTime: record.createdTime } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear el registro: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createRecordStep(
  input: CreateRecordInput
): Promise<CreateRecordResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as AirtableCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createRecordStep.maxRetries = 0;

export const _integrationType = "airtable";
