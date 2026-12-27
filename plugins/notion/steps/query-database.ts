import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasNotionCredentials, NOT_CONFIGURED_ERROR, notionRequest } from "../api";
import {
  asArray,
  pageRowToPlain,
  parseJsonArray,
  parseJsonObject,
  parseNotionId,
  type NotionRow,
} from "../text";
import type { NotionCredentials } from "../credentials";

type QueryDatabaseResult =
  | { success: true; data: { rows: NotionRow[]; count: number; hasMore: boolean } }
  | { success: false; error: { message: string } };

export type QueryDatabaseCoreInput = {
  databaseId: string;
  filter?: string;
  sorts?: string;
  pageSize?: string;
};
export type QueryDatabaseInput = StepInput &
  QueryDatabaseCoreInput & { integrationId?: string };

async function stepHandler(
  input: QueryDatabaseCoreInput,
  credentials: NotionCredentials
): Promise<QueryDatabaseResult> {
  if (!hasNotionCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const databaseId = parseNotionId(input.databaseId);
  if (!databaseId) {
    return { success: false, error: { message: "Falta el ID de la base" } };
  }

  const filter = parseJsonObject(input.filter);
  if ((input.filter ?? "").trim() && !filter) {
    return {
      success: false,
      error: { message: "El filtro tiene que ser un objeto JSON valido" },
    };
  }
  const sorts = parseJsonArray(input.sorts);
  if ((input.sorts ?? "").trim() && !sorts) {
    return {
      success: false,
      error: { message: "Los ordenes tienen que ser un array JSON valido" },
    };
  }

  const pageSize = Math.min(Math.max(Number(input.pageSize) || 25, 1), 100);
  const body: Record<string, unknown> = { page_size: pageSize };
  if (filter) {
    body.filter = filter;
  }
  if (sorts) {
    body.sorts = sorts;
  }

  try {
    const result = (await notionRequest(
      credentials,
      "POST",
      `/databases/${databaseId}/query`,
      body
    )) as { results?: unknown; has_more?: unknown };
    const rows = asArray(result.results).map(pageRowToPlain);
    return {
      success: true,
      data: {
        rows,
        count: rows.length,
        hasMore: result.has_more === true,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo consultar la base: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function queryDatabaseStep(
  input: QueryDatabaseInput
): Promise<QueryDatabaseResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as NotionCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
queryDatabaseStep.maxRetries = 0;

export const _integrationType = "notion";
