import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  brevoRequest,
  hasBrevoCredentials,
  normalizeEmail,
  NOT_CONFIGURED_ERROR,
  parseListIds,
} from "../api";
import type { BrevoCredentials } from "../credentials";

type AddContactResult =
  | { success: true; data: { id: string; email: string; lists: number[] } }
  | { success: false; error: { message: string } };

export type AddContactCoreInput = {
  email: string;
  name?: string;
  lists?: string;
  attributes?: string;
};
export type AddContactInput = StepInput &
  AddContactCoreInput & { integrationId?: string };

async function stepHandler(
  input: AddContactCoreInput,
  credentials: BrevoCredentials
): Promise<AddContactResult> {
  if (!hasBrevoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const email = normalizeEmail(input.email);
  if (!email) {
    return { success: false, error: { message: "El email del contacto no es valido" } };
  }
  const lists = parseListIds(input.lists);

  let attributes: Record<string, unknown> = {};
  if ((input.attributes ?? "").trim()) {
    try {
      const parsed = JSON.parse(input.attributes ?? "") as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { success: false, error: { message: "Los atributos tienen que ser un objeto JSON" } };
      }
      attributes = parsed as Record<string, unknown>;
    } catch {
      return { success: false, error: { message: "Los atributos tienen que ser un JSON valido" } };
    }
  }

  const body: Record<string, unknown> = {
    email,
    ...(lists.length ? { listIds: lists } : {}),
    updateEnabled: true,
    attributes: {
      ...attributes,
      ...((input.name ?? "").trim() ? { NOMBRE: input.name } : {}),
    },
  };

  try {
    const result = (await brevoRequest(credentials, "POST", "/contacts", body)) as {
      id?: unknown;
    };
    return {
      success: true,
      data: {
        id: result.id === undefined ? "" : String(result.id),
        email,
        lists,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo guardar el contacto: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function addContactStep(
  input: AddContactInput
): Promise<AddContactResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as BrevoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
addContactStep.maxRetries = 0;

export const _integrationType = "brevo";
