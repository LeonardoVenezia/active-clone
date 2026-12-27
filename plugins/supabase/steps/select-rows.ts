import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildFilters,
  hasSupabaseCredentials,
  NOT_CONFIGURED_ERROR,
  parseRows,
  parseTable,
  supabaseRequest,
} from "../api";
import type { SupabaseCredentials } from "../credentials";

type SelectRowsResult =
  | { success: true; data: { rows: Record<string, unknown>[]; count: number } }
  | { success: false; error: { message: string } };

export type SelectRowsCoreInput = {
  table: string;
  select?: string;
  filters?: string;
  limit?: string;
};
export type SelectRowsInput = StepInput &
  SelectRowsCoreInput & { integrationId?: string };

async function stepHandler(
  input: SelectRowsCoreInput,
  credentials: SupabaseCredentials
): Promise<SelectRowsResult> {
  if (!hasSupabaseCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const table = parseTable(input.table);
  if (!table) {
    return { success: false, error: { message: "El nombre de la tabla no es valido" } };
  }
  const filters = buildFilters(input.filters);
  if (!filters) {
    return {
      success: false,
      error: { message: "Los filtros tienen que ser un objeto JSON simple" },
    };
  }
  const limit = Math.min(Math.max(Number(input.limit) || 25, 1), 1000);
  filters.set("limit", String(limit));
  if ((input.select ?? "").trim()) {
    filters.set("select", (input.select as string).trim());
  }

  try {
    const raw = await supabaseRequest(credentials, "GET", table, { query: filters });
    const rows = parseRows(raw);
    return { success: true, data: { rows, count: rows.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron leer las filas: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function selectRowsStep(
  input: SelectRowsInput
): Promise<SelectRowsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as SupabaseCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
selectRowsStep.maxRetries = 0;

export const _integrationType = "supabase";
