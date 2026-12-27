import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildInventoryQuery,
  hasAmazonCredentials,
  NOT_CONFIGURED_ERROR,
  parseInventory,
  spRequest,
  type AmazonInventory,
} from "../api";
import type { AmazonCredentials } from "../credentials";

type GetInventoryResult =
  | { success: true; data: { inventory: AmazonInventory[]; count: number } }
  | { success: false; error: { message: string } };

export type GetInventoryInput = StepInput & {
  marketplaceId?: string;
  skus?: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetInventoryInput,
  credentials: AmazonCredentials
): Promise<GetInventoryResult> {
  if (!hasAmazonCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const built = buildInventoryQuery(input);
  if ("error" in built) {
    return { success: false, error: { message: built.error } };
  }
  try {
    const raw = await spRequest(
      credentials,
      "/fba/inventory/v1/summaries",
      built.query
    );
    const inventory = parseInventory(raw);
    return { success: true, data: { inventory, count: inventory.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer el stock: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getInventoryStep(
  input: GetInventoryInput
): Promise<GetInventoryResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as AmazonCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getInventoryStep.maxRetries = 0;

export const _integrationType = "amazon";
