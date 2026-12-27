import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { type BsaleList, bsaleRequest, hasBsaleCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { BsaleCredentials } from "../credentials";

type Detail = { variant?: { id?: number }; quantity?: number; netUnitValue?: number; netTotal?: number };
type Document = {
  id?: number;
  number?: number | string;
  documentTypeId?: number | string;
  total?: number;
  emissionDate?: number;
  details?: { items?: Detail[] } | Detail[];
};

type Result =
  | {
      success: true;
      id: number;
      number: string;
      total: string;
      emissionDate: string;
      details: { variantId: number; quantity: number; netUnitValue: number }[];
    }
  | { success: false; error: string };

export type GetDocumentInput = StepInput & { documentId: string; integrationId?: string };

async function stepHandler(input: GetDocumentInput, credentials: BsaleCredentials): Promise<Result> {
  if (!hasBsaleCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const documentId = Number(input.documentId);
  if (!Number.isFinite(documentId) || documentId <= 0) return { success: false, error: "Document ID must be a number" };
  try {
    const document = (await bsaleRequest(credentials, "GET", `/documents/${documentId}.json`)) as Document;
    const details = Array.isArray(document.details) ? document.details : (document.details?.items ?? []);
    return {
      success: true,
      id: Number(document.id ?? documentId),
      number: document.number === undefined ? "" : String(document.number),
      total: document.total === undefined ? "" : String(document.total),
      emissionDate: document.emissionDate ? new Date(document.emissionDate * 1000).toISOString() : "",
      details: details.map((detail) => ({
        variantId: Number(detail.variant?.id ?? 0),
        quantity: Number(detail.quantity ?? 0),
        netUnitValue: Number(detail.netUnitValue ?? 0),
      })),
    };
  } catch (error) {
    return { success: false, error: `Failed to get the document: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getDocumentStep(input: GetDocumentInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getDocumentStep.maxRetries = 0;

export const _integrationType = "bsale";
