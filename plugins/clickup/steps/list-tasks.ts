import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  clickupRequest,
  hasClickupCredentials,
  NOT_CONFIGURED_ERROR,
  parseTasks,
  type ClickupTask,
} from "../api";
import type { ClickupCredentials } from "../credentials";

type ListTasksResult =
  | { success: true; data: { tasks: ClickupTask[]; count: number } }
  | { success: false; error: { message: string } };

export type ListTasksCoreInput = { listId: string };
export type ListTasksInput = StepInput &
  ListTasksCoreInput & { integrationId?: string };

async function stepHandler(
  input: ListTasksCoreInput,
  credentials: ClickupCredentials
): Promise<ListTasksResult> {
  if (!hasClickupCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const listId = (input.listId ?? "").trim();
  if (!listId) {
    return { success: false, error: { message: "Falta el ID de la lista" } };
  }
  try {
    const raw = await clickupRequest(credentials, "GET", `/list/${listId}/task`);
    const tasks = parseTasks(raw);
    return { success: true, data: { tasks, count: tasks.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar las tareas: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listTasksStep(
  input: ListTasksInput
): Promise<ListTasksResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as ClickupCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listTasksStep.maxRetries = 0;

export const _integrationType = "clickup";
