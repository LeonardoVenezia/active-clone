import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildFilters,
  hasSupabaseCredentials,
  NOT_CONFIGURED_ERROR,
  parseJsonBody,
  parseRows,
  parseTable,
  supabaseRequest,
} from "../api";
import type { SupabaseCredentials } from "../credentials";

type UpdateRowsResult =
  | { success: true; data: { updated: number; rows: Record<string, unknown>[] } }
  | { success: false; error: { message: string } };

export type UpdateRowsCoreInput = {
  table: string;
  values: string;
  filters: string;
};
export type UpdateRowsInput = StepInput &
  UpdateRowsCoreInput & { integrationId?: string };

async function stepHandler(
  input: UpdateRowsCoreInput,
  credentials: SupabaseCredentials
): Promise<UpdateRowsResult> {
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
  const filters = buildFilters(input.filters);
  if (!filters || ![...filters.keys()].length) {
    return {
      success: false,
      error: {
        message: "Un update necesita filtros: sin ellos se tocaria la tabla entera",
      },
    };
  }

  try {
    const raw = await supabaseRequest(credentials, "PATCH", table, {
      query: filters,
      body: values,
      prefer: "return=representation",
    });
    const rows = parseRows(raw);
    return { success: true, data: { updated: rows.length, rows } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo actualizar: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function updateRowsStep(
  input: UpdateRowsInput
): Promise<UpdateRowsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as SupabaseCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
updateRowsStep.maxRetries = 0;

export const _integrationType = "supabase";
