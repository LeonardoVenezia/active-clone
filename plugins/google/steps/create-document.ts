import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, docsError, docsFetch } from "../docs-api";
import { buildInsertRequest, documentUrl } from "../docs-text";
import type { GoogleCredentials } from "../credentials";

type CreateDocumentResult =
  | {
      success: true;
      data: {
        documentId: string;
        title: string;
        link: string;
        textWritten: boolean;
      };
    }
  | { success: false; error: { message: string } };

export type CreateDocumentCoreInput = { title: string; text?: string };
export type CreateDocumentInput = StepInput &
  CreateDocumentCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateDocumentCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<CreateDocumentResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  const title = (input.title ?? "").trim();
  if (!title) {
    return { success: false, error: { message: "Falta el nombre del documento" } };
  }

  const created = await docsFetch(integrationId, credentials, "/documents", {
    method: "POST",
    body: { title },
  });
  if (!created.ok) {
    return {
      success: false,
      error: { message: docsError(created.status, created.error) },
    };
  }
  const createdData = created.data as { documentId?: unknown };
  const documentId =
    typeof createdData.documentId === "string" ? createdData.documentId : "";
  if (!documentId) {
    return {
      success: false,
      error: { message: "Google no devolvio el ID del documento creado" },
    };
  }

  const text = input.text ?? "";
  if (!text.trim()) {
    return {
      success: true,
      data: { documentId, title, link: documentUrl(documentId), textWritten: false },
    };
  }

  // Un documento nuevo tiene el cuerpo vacio en el indice 1: ahi entra el texto.
  const written = await docsFetch(
    integrationId,
    credentials,
    `/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    { method: "POST", body: buildInsertRequest(text, 1) }
  );
  if (!written.ok) {
    return {
      success: false,
      error: {
        message: `El documento se creo (${documentUrl(documentId)}) pero no se pudo escribir el texto: ${docsError(written.status, written.error)}`,
      },
    };
  }

  return {
    success: true,
    data: { documentId, title, link: documentUrl(documentId), textWritten: true },
  };
}

export async function createDocumentStep(
  input: CreateDocumentInput
): Promise<CreateDocumentResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
createDocumentStep.maxRetries = 0;

export const _integrationType = "google";
