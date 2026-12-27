import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { GoogleCredentials } from "../credentials";
import { bytesToBase64, DRIVE_API_URL, driveRaw } from "../drive-api";

type DownloadFileResult =
  | { success: true; data: { name: string; mimeType: string; size: number; contentBase64: string } }
  | { success: false; error: { message: string } };

export type DownloadFileCoreInput = { fileId: string };
export type DownloadFileInput = StepInput &
  DownloadFileCoreInput & { integrationId?: string };

async function stepHandler(
  input: DownloadFileCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<DownloadFileResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return {
      success: false,
      error: { message: "Google no esta conectado. Conecta tu cuenta en Conexiones." },
    };
  }
  if (!input.fileId) {
    return { success: false, error: { message: "Falta el ID del archivo" } };
  }

  const result = await driveRaw(
    integrationId,
    credentials,
    `${DRIVE_API_URL}/files/${encodeURIComponent(input.fileId)}?alt=media`
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  return {
    success: true,
    data: {
      name: "",
      mimeType: result.contentType,
      size: result.bytes.length,
      contentBase64: bytesToBase64(result.bytes),
    },
  };
}

export async function downloadFileStep(
  input: DownloadFileInput
): Promise<DownloadFileResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
downloadFileStep.maxRetries = 0;

export const _integrationType = "google";
