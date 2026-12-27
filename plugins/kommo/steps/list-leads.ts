import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasKommoCredentials, kommoRequest, NOT_CONFIGURED_ERROR } from "../api";
import type { KommoCredentials } from "../credentials";

type Result =
  | { success: true; count: number; leads: Array<Record<string, unknown>> }
  | { success: false; error: string };

type Input = StepInput & {
  limit?: string | number;
  page?: string | number;
  statusId?: string | number;
  query?: string;
  integrationId?: string;
};

async function stepHandler(input: Input, credentials: KommoCredentials): Promise<Result> {
  if (!hasKommoCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const limit = Math.min(Math.max(Number(input.limit ?? 50) || 50, 1), 250);
  const page = Math.max(Number(input.page ?? 1) || 1, 1);
  const params = new URLSearchParams({
    limit: String(limit),
    page: String(page),
    with: "contacts",
  });
  const statusId = String(input.statusId ?? "").trim();
  if (statusId) params.set("filter[status_id]", statusId);
  const query = String(input.query ?? "").trim();
  if (query) params.set("query", query);

  try {
    const data = (await kommoRequest(credentials, `/leads?${params.toString()}`)) as {
      _embedded?: { leads?: Array<Record<string, unknown>> };
    };
    const leads = data._embedded?.leads ?? [];
    return { success: true, count: leads.length, leads };
  } catch (error) {
    return {
      success: false,
      error: `No se pudieron listar los leads: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function listLeadsStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
listLeadsStep.maxRetries = 0;

export const _integrationType = "kommo";
