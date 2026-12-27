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

type MoveCardResult =
  | { success: true; data: { id: string; listId: string; name: string } }
  | { success: false; error: { message: string } };

export type MoveCardCoreInput = { cardId: string; listId: string };
export type MoveCardInput = StepInput &
  MoveCardCoreInput & { integrationId?: string };

async function stepHandler(
  input: MoveCardCoreInput,
  credentials: TrelloCredentials
): Promise<MoveCardResult> {
  if (!hasTrelloCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const cardId = parseTrelloId(input.cardId);
  const listId = parseTrelloId(input.listId);
  if (!(cardId && listId)) {
    return {
      success: false,
      error: { message: "Faltan el ID de la tarjeta o el de la lista destino" },
    };
  }
  try {
    const raw = await trelloRequest(credentials, "PUT", `/cards/${cardId}`, {
      body: { idList: listId },
    });
    const card = parseCard(raw);
    return { success: true, data: { id: card.id, listId: card.listId, name: card.name } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo mover la tarjeta: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function moveCardStep(
  input: MoveCardInput
): Promise<MoveCardResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as TrelloCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
moveCardStep.maxRetries = 0;

export const _integrationType = "trello";
