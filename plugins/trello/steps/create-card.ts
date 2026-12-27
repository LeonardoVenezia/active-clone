import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasTrelloCredentials,
  NOT_CONFIGURED_ERROR,
  parseCard,
  parseTrelloId,
  trelloRequest,
} from "../api";
import type { TrelloCredentials } from "../credentials";

type CreateCardResult =
  | { success: true; data: { id: string; name: string; url: string } }
  | { success: false; error: { message: string } };

export type CreateCardCoreInput = {
  listId: string;
  name: string;
  desc?: string;
  due?: string;
};
export type CreateCardInput = StepInput &
  CreateCardCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateCardCoreInput,
  credentials: TrelloCredentials
): Promise<CreateCardResult> {
  if (!hasTrelloCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const listId = parseTrelloId(input.listId);
  if (!listId) {
    return { success: false, error: { message: "Falta el ID de la lista" } };
  }
  if (!(input.name ?? "").trim()) {
    return { success: false, error: { message: "Falta el titulo de la tarjeta" } };
  }
  try {
    const raw = await trelloRequest(credentials, "POST", "/cards", {
      body: {
        idList: listId,
        name: input.name,
        ...((input.desc ?? "").trim() ? { desc: input.desc as string } : {}),
        ...((input.due ?? "").trim() ? { due: input.due as string } : {}),
      },
    });
    const card = parseCard(raw);
    return { success: true, data: { id: card.id, name: card.name, url: card.url } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear la tarjeta: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createCardStep(
  input: CreateCardInput
): Promise<CreateCardResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as TrelloCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createCardStep.maxRetries = 0;

export const _integrationType = "trello";
