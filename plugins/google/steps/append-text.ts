import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, docsError, docsFetch } from "../docs-api";
import {
  buildInsertRequest,
  documentEndIndex,
  parseDocumentId,
} from "../docs-text";
import type { GoogleCredentials } from "../credentials";

type AppendTextResult =
  | { success: true; data: { documentId: string; charactersAdded: number } }
  | { success: false; error: { message: string } };

export type AppendTextCoreInput = { documentId: string; text: string };
export type AppendTextInput = StepInput &
  AppendTextCoreInput & { integrationId?: string };

async function stepHandler(
  input: AppendTextCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<AppendTextResult> {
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
  const text = input.text ?? "";
  if (!text.trim()) {
    return { success: false, error: { message: "Falta el texto a agregar" } };
  }

  // El indice final no viene en ningun otro lado: hay que leer el documento.
  const current = await docsFetch(
    integrationId,
    credentials,
    `/documents/${encodeURIComponent(documentId)}`
  );
  if (!current.ok) {
    return {
      success: false,
      error: { message: docsError(current.status, current.error) },
    };
  }
  const endIndex = documentEndIndex(current.data);
  if (endIndex === null) {
    return {
      success: false,
      error: { message: "No pude ubicar el final del documento" },
    };
  }

  const written = await docsFetch(
    integrationId,
    credentials,
    `/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    { method: "POST", body: buildInsertRequest(text, endIndex) }
  );
  if (!written.ok) {
    return {
      success: false,
      error: { message: docsError(written.status, written.error) },
    };
  }

  return { success: true, data: { documentId, charactersAdded: text.length } };
}

export async function appendTextStep(
  input: AppendTextInput
): Promise<AppendTextResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
appendTextStep.maxRetries = 0;

export const _integrationType = "google";
