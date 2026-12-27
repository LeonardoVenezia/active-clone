import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasNotionCredentials, NOT_CONFIGURED_ERROR, notionRequest } from "../api";
import {
  pageProperties,
  parseJsonObject,
  parseNotionId,
  textToBlocks,
} from "../text";
import type { NotionCredentials } from "../credentials";

type CreatePageResult =
  | { success: true; data: { id: string; url: string } }
  | { success: false; error: { message: string } };

export type CreatePageCoreInput = {
  parentType?: string;
  parentId: string;
  title: string;
  properties?: string;
  text?: string;
};
export type CreatePageInput = StepInput &
  CreatePageCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreatePageCoreInput,
  credentials: NotionCredentials
): Promise<CreatePageResult> {
  if (!hasNotionCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const parentId = parseNotionId(input.parentId);
  if (!parentId) {
    return {
      success: false,
      error: { message: "Falta el ID de la pagina o base donde crear" },
    };
  }
  const parentType = input.parentType === "database" ? "database" : "page";
  const extra = parseJsonObject(input.properties);
  if ((input.properties ?? "").trim() && !extra) {
    return {
      success: false,
      error: { message: "Las propiedades tienen que ser un objeto JSON valido" },
    };
  }
  const title = (input.title ?? "").trim();
  if (!title && !extra) {
    return {
      success: false,
      error: { message: "Ponele un titulo o pasa las propiedades" },
    };
  }

  const children = textToBlocks(input.text ?? "");
  const body: Record<string, unknown> = {
    parent: parentType === "database" ? { database_id: parentId } : { page_id: parentId },
    properties: pageProperties(title, extra),
  };
  if (children.length) {
    body.children = children.slice(0, 100);
  }

  try {
    const created = (await notionRequest(credentials, "POST", "/pages", body)) as {
      id?: unknown;
      url?: unknown;
    };
    return {
      success: true,
      data: {
        id: typeof created.id === "string" ? created.id : "",
        url: typeof created.url === "string" ? created.url : "",
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear la pagina: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createPageStep(
  input: CreatePageInput
): Promise<CreatePageResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as NotionCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createPageStep.maxRetries = 0;

export const _integrationType = "notion";
