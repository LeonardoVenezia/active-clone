import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasSiigoCredentials,
  NOT_CONFIGURED_ERROR,
  parseCustomers,
  siigoRequest,
  type SiigoCustomer,
} from "../api";
import type { SiigoCredentials } from "../credentials";

type ListCustomersResult =
  | { success: true; data: { customers: SiigoCustomer[]; count: number } }
  | { success: false; error: { message: string } };

export type ListCustomersInput = StepInput & {
  identification?: string;
  limit?: string;
  integrationId?: string;
};

async function stepHandler(
  input: ListCustomersInput,
  credentials: SiigoCredentials
): Promise<ListCustomersResult> {
  if (!hasSiigoCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const identification = (input.identification ?? "").trim();
  try {
    const raw = await siigoRequest(credentials, "/v1/customers", {
      query: identification ? { identification } : {},
    });
    const customers = parseCustomers(raw);
    const limit = Number(input.limit) || 0;
    const trimmed = limit > 0 ? customers.slice(0, limit) : customers;
    return { success: true, data: { customers: trimmed, count: trimmed.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los clientes: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listCustomersStep(
  input: ListCustomersInput
): Promise<ListCustomersResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as SiigoCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listCustomersStep.maxRetries = 0;

export const _integrationType = "siigo";
