import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, docsError, docsFetch } from "../docs-api";
import { buildReplaceRequest, parseDocumentId } from "../docs-text";
import type { GoogleCredentials } from "../credentials";

type ReplaceTextResult =
  | { success: true; data: { documentId: string; replacements: number } }
  | { success: false; error: { message: string } };

export type ReplaceTextCoreInput = {
  documentId: string;
  find: string;
  replace?: string;
  matchCase?: string;
};
export type ReplaceTextInput = StepInput &
  ReplaceTextCoreInput & { integrationId?: string };

async function stepHandler(
  input: ReplaceTextCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<ReplaceTextResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  const documentId = parseDocumentId(input.documentId);
  if (!documentId) {
    return {
      success: false,
      error: { message: "Falta el ID o la URL del documento" },
    };
  }
  const find = input.find ?? "";
  if (!find) {
    return {
      success: false,
      error: { message: "Falta el texto a buscar" },
    };
  }

  const body = buildReplaceRequest(
    find,
    input.replace ?? "",
    input.matchCase === "true" || input.matchCase === "si"
  );
  const result = await docsFetch(
    integrationId,
    credentials,
    `/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    { method: "POST", body }
  );
  if (!result.ok) {
    return {
      success: false,
      error: { message: docsError(result.status, result.error) },
    };
  }

  const data = result.data as { replies?: Array<{ replaceAllText?: { occurrencesChanged?: unknown } }> };
  const first = data.replies?.[0]?.replaceAllText?.occurrencesChanged;
  return {
    success: true,
    data: {
      documentId,
      replacements: typeof first === "number" ? first : 0,
    },
  };
}

export async function replaceTextStep(
  input: ReplaceTextInput
): Promise<ReplaceTextResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
replaceTextStep.maxRetries = 0;

export const _integrationType = "google";
