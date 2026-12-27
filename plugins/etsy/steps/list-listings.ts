import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  etsyRequest,
  hasEtsyCredentials,
  NOT_CONFIGURED_ERROR,
  parseListings,
  requireShopId,
  type EtsyListing,
} from "../api";
import type { EtsyCredentials } from "../credentials";

type ListListingsResult =
  | { success: true; data: { listings: EtsyListing[]; count: number } }
  | { success: false; error: { message: string } };

export type ListListingsInput = StepInput & {
  shopId?: string;
  limit?: string;
  integrationId?: string;
};

async function stepHandler(
  input: ListListingsInput,
  credentials: EtsyCredentials
): Promise<ListListingsResult> {
  if (!hasEtsyCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const shop = requireShopId(input.shopId);
  if ("error" in shop) {
    return { success: false, error: { message: shop.error } };
  }
  const limit = Number(input.limit);
  try {
    const raw = await etsyRequest(
      credentials,
      `/shops/${shop.shopId}/listings/active`,
      limit > 0 ? { limit: String(Math.min(100, Math.floor(limit))) } : {}
    );
    const listings = parseListings(raw);
    return { success: true, data: { listings, count: listings.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudieron listar los listings: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function listListingsStep(
  input: ListListingsInput
): Promise<ListListingsResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as EtsyCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listListingsStep.maxRetries = 0;

export const _integrationType = "etsy";
