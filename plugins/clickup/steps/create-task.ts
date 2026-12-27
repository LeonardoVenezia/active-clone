import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  clickupRequest,
  hasClickupCredentials,
  NOT_CONFIGURED_ERROR,
  parseTask,
} from "../api";
import type { ClickupCredentials } from "../credentials";

type CreateTaskResult =
  | { success: true; data: { id: string; name: string; url: string } }
  | { success: false; error: { message: string } };

export type CreateTaskCoreInput = {
  listId: string;
  name: string;
  description?: string;
  dueDate?: string;
};
export type CreateTaskInput = StepInput &
  CreateTaskCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateTaskCoreInput,
  credentials: ClickupCredentials
): Promise<CreateTaskResult> {
  if (!hasClickupCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const listId = (input.listId ?? "").trim();
  if (!listId) {
    return { success: false, error: { message: "Falta el ID de la lista" } };
  }
  if (!(input.name ?? "").trim()) {
    return { success: false, error: { message: "Falta el nombre de la tarea" } };
  }
  const dueDate = (input.dueDate ?? "").trim();
  const due = dueDate ? Number(dueDate) : null;
  if (dueDate && (!Number.isFinite(due) || (due as number) <= 0)) {
    return {
      success: false,
      error: { message: "La fecha limite va en milisegundos (epoch)" },
    };
  }

  try {
    const raw = await clickupRequest(credentials, "POST", `/list/${listId}/task`, {
      name: input.name,
      ...((input.description ?? "").trim()
        ? { description: input.description as string }
        : {}),
      ...(due ? { due_date: due } : {}),
    });
    const task = parseTask(raw);
    return { success: true, data: { id: task.id, name: task.name, url: task.url } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo crear la tarea: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createTaskStep(
  input: CreateTaskInput
): Promise<CreateTaskResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as ClickupCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createTaskStep.maxRetries = 0;

export const _integrationType = "clickup";
