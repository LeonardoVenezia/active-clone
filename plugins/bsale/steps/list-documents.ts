import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { type BsaleList, bsaleRequest, hasBsaleCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { BsaleCredentials } from "../credentials";

type Document = { id?: number; number?: number | string; documentTypeId?: number | string; total?: number; emissionDate?: number };

type Result =
  | {
      success: true;
      count: number;
      documents: { id: number; number: string; documentTypeId: number; total: string; emissionDate: string }[];
      truncated: boolean;
    }
  | { success: false; error: string };

export type ListDocumentsInput = StepInput & { limit?: string; offset?: string; integrationId?: string };

function isoDate(seconds?: number): string {
  if (!seconds) return "";
  return new Date(seconds * 1000).toISOString();
}

async function stepHandler(input: ListDocumentsInput, credentials: BsaleCredentials): Promise<Result> {
  if (!hasBsaleCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const limit = Math.min(Math.max(Number(input.limit) || 25, 1), 50);
  const offset = Math.max(Number(input.offset) || 0, 0);
  try {
    const data = (await bsaleRequest(credentials, "GET", "/documents.json", { limit, offset })) as BsaleList<Document>;
    const items = data.items ?? [];
    return {
      success: true,
      count: Number(data.count ?? items.length),
      documents: items.map((document) => ({
        id: Number(document.id ?? 0),
        number: document.number === undefined ? "" : String(document.number),
        documentTypeId: Number(document.documentTypeId ?? 0),
        total: document.total === undefined ? "" : String(document.total),
        emissionDate: isoDate(document.emissionDate),
      })),
      truncated: offset + items.length < Number(data.count ?? items.length),
    };
  } catch (error) {
    return { success: false, error: `Failed to list documents: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function listDocumentsStep(input: ListDocumentsInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listDocumentsStep.maxRetries = 0;

export const _integrationType = "bsale";
