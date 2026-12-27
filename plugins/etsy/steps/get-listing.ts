import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  etsyRequest,
  hasEtsyCredentials,
  NOT_CONFIGURED_ERROR,
  parseListing,
  type EtsyListing,
} from "../api";
import type { EtsyCredentials } from "../credentials";

type GetListingResult =
  | { success: true; data: EtsyListing }
  | { success: false; error: { message: string } };

export type GetListingInput = StepInput & {
  listingId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: GetListingInput,
  credentials: EtsyCredentials
): Promise<GetListingResult> {
  if (!hasEtsyCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const listingId = (input.listingId ?? "").trim();
  if (!listingId) {
    return { success: false, error: { message: "Falta el id del listing" } };
  }
  if (!/^\d+$/.test(listingId)) {
    return { success: false, error: { message: "El id del listing de Etsy es un numero" } };
  }
  try {
    const raw = await etsyRequest(credentials, `/listings/${listingId}`, {
      includes: "Images",
    });
    return { success: true, data: parseListing(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo leer el listing: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function getListingStep(
  input: GetListingInput
): Promise<GetListingResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as EtsyCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getListingStep.maxRetries = 0;

export const _integrationType = "etsy";
