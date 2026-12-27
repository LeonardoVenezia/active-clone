import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasSupabaseCredentials,
  NOT_CONFIGURED_ERROR,
  parseJsonBody,
  parseRows,
  parseTable,
  supabaseRequest,
} from "../api";
import type { SupabaseCredentials } from "../credentials";

type InsertRowResult =
  | { success: true; data: { inserted: number; rows: Record<string, unknown>[] } }
  | { success: false; error: { message: string } };

export type InsertRowCoreInput = { table: string; values: string };
export type InsertRowInput = StepInput &
  InsertRowCoreInput & { integrationId?: string };

async function stepHandler(
  input: InsertRowCoreInput,
  credentials: SupabaseCredentials
): Promise<InsertRowResult> {
  if (!hasSupabaseCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const table = parseTable(input.table);
  if (!table) {
    return { success: false, error: { message: "El nombre de la tabla no es valido" } };
  }
  const values = parseJsonBody(input.values);
  if (!values || !Object.keys(values).length) {
    return {
      success: false,
      error: { message: "Los valores tienen que ser un objeto JSON con al menos una clave" },
    };
  }

  try {
    const raw = await supabaseRequest(credentials, "POST", table, {
      body: values,
      prefer: "return=representation",
    });
    const rows = parseRows(raw);
    return { success: true, data: { inserted: rows.length || 1, rows } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo insertar: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function insertRowStep(
  input: InsertRowInput
): Promise<InsertRowResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as SupabaseCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
insertRowStep.maxRetries = 0;

export const _integrationType = "supabase";
