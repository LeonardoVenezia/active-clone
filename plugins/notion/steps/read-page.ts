import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasNotionCredentials, NOT_CONFIGURED_ERROR, notionRequest } from "../api";
import {
  asArray,
  asObject,
  blockToPlainText,
  pageRowToPlain,
  parseNotionId,
} from "../text";
import type { NotionCredentials } from "../credentials";

type ReadPageResult =
  | {
      success: true;
      data: {
        id: string;
        title: string;
        url: string;
        text: string;
        blocks: number;
        truncated: boolean;
      };
    }
  | { success: false; error: { message: string } };

export type ReadPageCoreInput = { pageId: string; maxBlocks?: string };
export type ReadPageInput = StepInput &
  ReadPageCoreInput & { integrationId?: string };

const MAX_DEPTH = 2;

async function childrenOf(
  credentials: NotionCredentials,
  blockId: string,
  maxBlocks: number
): Promise<unknown[]> {
  const blocks: unknown[] = [];
  let cursor: string | undefined;
  while (blocks.length < maxBlocks) {
    const query = cursor ? `?page_size=100&start_cursor=${cursor}` : "?page_size=100";
    const page = (await notionRequest(
      credentials,
      "GET",
      `/blocks/${blockId}/children${query}`
    )) as { results?: unknown; next_cursor?: unknown; has_more?: unknown };
    blocks.push(...asArray(page.results));
    if (page.has_more !== true || typeof page.next_cursor !== "string") {
      break;
    }
    cursor = page.next_cursor;
  }
  return blocks.slice(0, maxBlocks);
}

async function render(
  credentials: NotionCredentials,
  blockId: string,
  maxBlocks: number,
  depth: number,
  budget: { left: number }
): Promise<string[]> {
  if (depth > MAX_DEPTH || budget.left <= 0) {
    return [];
  }
  const blocks = await childrenOf(credentials, blockId, Math.min(100, budget.left));
  const lines: string[] = [];
  for (const block of blocks) {
    if (budget.left <= 0) {
      break;
    }
    budget.left -= 1;
    const text = blockToPlainText(block);
    if (text) {
      lines.push(`${"  ".repeat(depth)}${text}`);
    }
    const hasChildren = asObject(block)?.has_children === true;
    const id = asObject(block)?.id;
    if (hasChildren && typeof id === "string") {
      lines.push(...(await render(credentials, id, maxBlocks, depth + 1, budget)));
    }
  }
  return lines;
}

async function stepHandler(
  input: ReadPageCoreInput,
  credentials: NotionCredentials
): Promise<ReadPageResult> {
  if (!hasNotionCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const pageId = parseNotionId(input.pageId);
  if (!pageId) {
    return { success: false, error: { message: "Falta el ID de la pagina" } };
  }
  const maxBlocks = Math.min(Math.max(Number(input.maxBlocks) || 300, 1), 500);

  try {
    const page = await notionRequest(credentials, "GET", `/pages/${pageId}`);
    const row = pageRowToPlain(page);
    const budget = { left: maxBlocks };
    const lines = await render(credentials, pageId, maxBlocks, 0, budget);
    return {
      success: true,
      data: {
        id: row.id || pageId,
        title: row.title,
        url: row.url,
        text: lines.join("\n"),
        blocks: maxBlocks - budget.left,
        truncated: budget.left <= 0,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer la pagina: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function readPageStep(
  input: ReadPageInput
): Promise<ReadPageResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as NotionCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
readPageStep.maxRetries = 0;

export const _integrationType = "notion";
