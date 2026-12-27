import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { type BsaleList, bsaleRequest, hasBsaleCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { BsaleCredentials } from "../credentials";

type Client = {
  id?: number;
  code?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
};

type Result =
  | {
      success: true;
      count: number;
      clients: { id: number; code: string; name: string; email: string; phone: string }[];
      truncated: boolean;
    }
  | { success: false; error: string };

export type ListClientsInput = StepInput & { limit?: string; offset?: string; integrationId?: string };

async function stepHandler(input: ListClientsInput, credentials: BsaleCredentials): Promise<Result> {
  if (!hasBsaleCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const limit = Math.min(Math.max(Number(input.limit) || 25, 1), 50);
  const offset = Math.max(Number(input.offset) || 0, 0);
  try {
    const data = (await bsaleRequest(credentials, "GET", "/clients.json", { limit, offset })) as BsaleList<Client>;
    const items = data.items ?? [];
    return {
      success: true,
      count: Number(data.count ?? items.length),
      clients: items.map((client) => ({
        id: Number(client.id ?? 0),
        code: client.code ?? "",
        name: [client.firstName, client.lastName].filter(Boolean).join(" ").trim(),
        email: client.email ?? "",
        phone: client.phone ?? "",
      })),
      truncated: offset + items.length < Number(data.count ?? items.length),
    };
  } catch (error) {
    return { success: false, error: `Failed to list clients: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function listClientsStep(input: ListClientsInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listClientsStep.maxRetries = 0;

export const _integrationType = "bsale";
