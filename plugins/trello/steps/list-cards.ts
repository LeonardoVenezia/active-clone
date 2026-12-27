import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasTrelloCredentials,
  NOT_CONFIGURED_ERROR,
  parseCards,
  parseTrelloId,
  trelloRequest,
  type TrelloCard,
} from "../api";
import type { TrelloCredentials } from "../credentials";

type ListCardsResult =
  | { success: true; data: { cards: TrelloCard[]; count: number } }
  | { success: false; error: { message: string } };

export type ListCardsCoreInput = { listId: string };
export type ListCardsInput = StepInput &
  ListCardsCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListCardsCoreInput,
  credentials: TrelloCredentials
): Promise<ListCardsResult> {
  if (!hasTrelloCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const listId = parseTrelloId(input.listId);
  if (!listId) {
    return { success: false, error: { message: "Falta el ID de la lista" } };
  }
  try {
    const raw = await trelloRequest(credentials, "GET", `/lists/${listId}/cards`, {
      query: { fields: "name,desc,due,idList,url,closed" },
    });
    const cards = parseCards(raw);
    return { success: true, data: { cards, count: cards.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar las tarjetas: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listCardsStep(
  input: ListCardsInput
): Promise<ListCardsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as TrelloCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listCardsStep.maxRetries = 0;

export const _integrationType = "trello";
