import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasJumpsellerCredentials, jumpsellerRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { JumpsellerCredentials } from "../credentials";

type Store = { id?: number; name?: string; url?: string; email?: string; currency?: string; country?: string };

type Result =
  | { success: true; id: number | null; name: string; url: string; email: string; currency: string }
  | { success: false; error: string };

export type GetStoreInfoInput = StepInput & { integrationId?: string };

async function stepHandler(_input: GetStoreInfoInput, credentials: JumpsellerCredentials): Promise<Result> {
  if (!hasJumpsellerCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  try {
    const data = (await jumpsellerRequest(credentials, "GET", "/store/info.json")) as { store?: Store } & Store;
    const store = (data.store ?? data) as Store;
    return {
      success: true,
      id: store.id ?? null,
      name: store.name ?? "",
      url: store.url ?? "",
      email: store.email ?? "",
      currency: store.currency ?? "",
    };
  } catch (error) {
    return { success: false, error: `Failed to read the store: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getStoreInfoStep(input: GetStoreInfoInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getStoreInfoStep.maxRetries = 0;

export const _integrationType = "jumpseller";
