import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { base64ToBytes, graphRaw, NOT_CONNECTED_ERROR } from "../graph-api";

type UploadFileResult =
  | { success: true; data: { id: string; name: string; webUrl: string } }
  | { success: false; error: { message: string } };

export type UploadFileCoreInput = {
  path: string;
  contentBase64: string;
  mimeType?: string;
};

export type UploadFileInput = StepInput &
  UploadFileCoreInput & { integrationId?: string };

async function stepHandler(
  input: UploadFileCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<UploadFileResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  if (!(input.path && input.contentBase64)) {
    return { success: false, error: { message: "Faltan la ruta o el contenido" } };
  }
  const cleanPath = input.path.startsWith("/") ? input.path : `/${input.path}`;

  const result = await graphRaw(
    integrationId,
    credentials,
    `/me/drive/root:${cleanPath}:/content`,
    {
      method: "PUT",
      headers: {
        "content-type": input.mimeType || "application/octet-stream",
      },
      body: base64ToBytes(input.contentBase64),
    }
  );
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = JSON.parse(new TextDecoder().decode(result.bytes)) as {
    id?: string;
    name?: string;
    webUrl?: string;
  };
  return {
    success: true,
    data: {
      id: data.id ?? "",
      name: data.name ?? input.path,
      webUrl: data.webUrl ?? "",
    },
  };
}

export async function uploadFileStep(
  input: UploadFileInput
): Promise<UploadFileResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
uploadFileStep.maxRetries = 0;

export const _integrationType = "microsoft";
