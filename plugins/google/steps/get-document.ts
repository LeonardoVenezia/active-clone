import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { NOT_CONNECTED_ERROR, docsError, docsFetch } from "../docs-api";
import { documentTitle, documentToPlainText, parseDocumentId } from "../docs-text";
import type { GoogleCredentials } from "../credentials";

type GetDocumentResult =
  | {
      success: true;
      data: {
        documentId: string;
        title: string;
        text: string;
        content: string;
        characters: number;
        link: string;
      };
    }
  | { success: false; error: { message: string } };

export type GetDocumentCoreInput = { documentId: string };
export type GetDocumentInput = StepInput &
  GetDocumentCoreInput & { integrationId?: string };

async function stepHandler(
  input: GetDocumentCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<GetDocumentResult> {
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

  const result = await docsFetch(
    integrationId,
    credentials,
    `/documents/${encodeURIComponent(documentId)}`
  );
  if (!result.ok) {
    return {
      success: false,
      error: { message: docsError(result.status, result.error) },
    };
  }

  const text = documentToPlainText(result.data);
  return {
    success: true,
    data: {
      documentId,
      title: documentTitle(result.data),
      text,
      content: text,
      characters: text.length,
      link: `https://docs.google.com/document/d/${documentId}/edit`,
    },
  };
}

export async function getDocumentStep(
  input: GetDocumentInput
): Promise<GetDocumentResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
getDocumentStep.maxRetries = 0;

export const _integrationType = "google";
