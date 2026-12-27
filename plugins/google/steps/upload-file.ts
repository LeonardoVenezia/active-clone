import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { GoogleCredentials } from "../credentials";
import { base64ToBytes, DRIVE_UPLOAD_URL, driveRaw } from "../drive-api";

type UploadFileResult =
  | { success: true; data: { id: string; name: string; webViewLink: string } }
  | { success: false; error: { message: string } };

export type UploadFileCoreInput = {
  name: string;
  contentBase64: string;
  mimeType?: string;
  folderId?: string;
};

export type UploadFileInput = StepInput &
  UploadFileCoreInput & { integrationId?: string };

function concat(parts: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function stepHandler(
  input: UploadFileCoreInput,
  credentials: GoogleCredentials,
  integrationId?: string
): Promise<UploadFileResult> {
  if (!credentials.GOOGLE_ACCESS_TOKEN) {
    return {
      success: false,
      error: { message: "Google no esta conectado. Conecta tu cuenta en Conexiones." },
    };
  }
  if (!(input.name && input.contentBase64)) {
    return { success: false, error: { message: "Faltan el nombre o el contenido" } };
  }

  const mimeType = input.mimeType || "application/octet-stream";
  const boundary = "instinct-drive-boundary";
  const encoder = new TextEncoder();
  const metadata = JSON.stringify({
    name: input.name,
    mimeType,
    ...(input.folderId ? { parents: [input.folderId] } : {}),
  });

  const body = concat([
    encoder.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`
    ),
    encoder.encode(`--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
    base64ToBytes(input.contentBase64),
    encoder.encode(`\r\n--${boundary}--`),
  ]);

  const result = await driveRaw(
    integrationId,
    credentials,
    `${DRIVE_UPLOAD_URL}/files?uploadType=multipart&fields=id,name,webViewLink`,
    {
      method: "POST",
      headers: { "content-type": `multipart/related; boundary=${boundary}` },
      body,
    }
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = JSON.parse(new TextDecoder().decode(result.bytes)) as {
    id?: string;
    name?: string;
    webViewLink?: string;
  };
  return {
    success: true,
    data: {
      id: data.id ?? "",
      name: data.name ?? input.name,
      webViewLink: data.webViewLink ?? "",
    },
  };
}

export async function uploadFileStep(
  input: UploadFileInput
): Promise<UploadFileResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as GoogleCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
uploadFileStep.maxRetries = 0;

export const _integrationType = "google";
