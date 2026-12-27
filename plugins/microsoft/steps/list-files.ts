import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { MicrosoftCredentials } from "../credentials";
import { graphFetch, NOT_CONNECTED_ERROR } from "../graph-api";

type DriveItem = {
  id: string;
  name: string;
  size: number;
  modifiedAt: string;
  isFolder: boolean;
  webUrl: string;
};

type ListFilesResult =
  | { success: true; data: { files: DriveItem[]; count: number } }
  | { success: false; error: { message: string } };

export type ListFilesCoreInput = { query?: string; limit?: string | number };
export type ListFilesInput = StepInput &
  ListFilesCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListFilesCoreInput,
  credentials: MicrosoftCredentials,
  integrationId?: string
): Promise<ListFilesResult> {
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return { success: false, error: { message: NOT_CONNECTED_ERROR } };
  }
  const limit = Math.min(Math.max(Number(input.limit ?? 20) || 20, 1), 100);
  const select = "id,name,size,lastModifiedDateTime,folder,file,webUrl";
  const path = input.query
    ? `/me/drive/root/search(q='${input.query.replace(/'/g, "''")}')?$top=${limit}&$select=${select}`
    : `/me/drive/root/children?$top=${limit}&$select=${select}`;

  const result = await graphFetch(integrationId, credentials, path);
  if (!result.ok) {
    return { success: false, error: { message: result.error } };
  }
  const data = result.data as {
    value?: {
      id?: string;
      name?: string;
      size?: number;
      lastModifiedDateTime?: string;
      webUrl?: string;
      folder?: unknown;
    }[];
  };
  const files = (data.value ?? []).map((item) => ({
    id: item.id ?? "",
    name: item.name ?? "",
    size: item.size ?? 0,
    modifiedAt: item.lastModifiedDateTime ?? "",
    isFolder: Boolean(item.folder),
    webUrl: item.webUrl ?? "",
  }));
  return { success: true, data: { files, count: files.length } };
}

export async function listFilesStep(
  input: ListFilesInput
): Promise<ListFilesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as MicrosoftCredentials)
    : {};

  return withStepLogging(input, () =>
    stepHandler(input, credentials, input.integrationId)
  );
}
listFilesStep.maxRetries = 0;

export const _integrationType = "microsoft";
