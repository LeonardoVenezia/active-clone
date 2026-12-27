import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { GoogleCredentials } from "../credentials";
import { driveJson } from "../drive-api";

type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size: string;
  webViewLink: string;
};

type ListFilesResult =
  | { success: true; data: { files: DriveFile[]; count: number } }
  | { success: false; error: { message: string } };

export type ListFilesCoreInput = { query?: string; limit?: string | number };
export type ListFilesInput = StepInput &
  ListFilesCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListFilesCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<ListFilesResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return {
      success: false,
      error: { message: "Google no esta conectado. Conecta tu cuenta en Conexiones." },
    };
  }
  const limit = Math.min(Math.max(Number(input.limit ?? 20) || 20, 1), 100);
  // drive.file solo ve lo que la app creó o lo que la persona eligió con el
  // selector de Drive, que es justo el alcance sin auditoría.
  const q = input.query
    ? `trashed = false and name contains '${input.query.replace(/'/g, "\\'")}'`
    : "trashed = false";
  const params = new URLSearchParams({
    q,
    pageSize: String(limit),
    fields: "files(id,name,mimeType,modifiedTime,size,webViewLink)",
    orderBy: "modifiedTime desc",
  });

  const result = await driveJson(integrationId, credentials, `/files?${params.toString()}`);
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as { files?: Partial<DriveFile>[] };
  const files = (data.files ?? []).map((file) => ({
    id: file.id ?? "",
    name: file.name ?? "",
    mimeType: file.mimeType ?? "",
    modifiedTime: file.modifiedTime ?? "",
    size: file.size ?? "",
    webViewLink: file.webViewLink ?? "",
  }));
  return { success: true, data: { files, count: files.length } };
}

export async function listFilesStep(input: ListFilesInput): Promise<ListFilesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
listFilesStep.maxRetries = 0;

export const _integrationType = "google";
