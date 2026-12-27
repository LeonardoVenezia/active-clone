import "server-only";

// POST /api/session/{requestId} on PlacetoPay Checkout: reads the state of a
// payment session, following the official Node SDK (MIT).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { PlacetoPayCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  buildAuth,
  readPlacetoPayError,
  resolveBaseUrl,
} from "./shared";

type GetSessionResult =
  | {
      success: true;
      status: string;
      reference: string;
      amount: number;
      currency: string;
      authorization: string;
      internalReference: string;
    }
  | { success: false; error: string };

export type GetSessionInput = StepInput & {
  requestId: string;
  integrationId?: string;
};

type RawSession = {
  status?: { status?: string; message?: string };
  request?: {
    payment?: {
      reference?: string;
      amount?: { total?: number; currency?: string };
    };
  };
  payment?: Array<{
    reference?: string;
    amount?: { total?: number; currency?: string };
    authorization?: string;
    internalReference?: string;
  }>;
};

async function stepHandler(
  input: GetSessionInput,
  credentials: PlacetoPayCredentials
): Promise<GetSessionResult> {
  const login = credentials.PLACETOPAY_LOGIN;
  const secretKey = credentials.PLACETOPAY_SECRET_KEY;

  if (!(login && secretKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const requestId = input.requestId?.toString().trim();
  if (!requestId) {
    return { success: false, error: "The requestId of the session is required" };
  }

  const baseUrl = resolveBaseUrl(credentials.PLACETOPAY_ENVIRONMENT);

  try {
    const response = await fetch(`${baseUrl}/api/session/${encodeURIComponent(requestId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auth: await buildAuth(login, secretKey) }),
    });

    if (!response.ok) {
      return {
        success: false,
        error: await readPlacetoPayError(response, "Failed to read the PlacetoPay session"),
      };
    }

    const data = (await response.json()) as RawSession;
    const payment = data.payment?.[0];

    return {
      success: true,
      status: data.status?.status ?? "",
      reference: payment?.reference ?? data.request?.payment?.reference ?? "",
      amount: payment?.amount?.total ?? data.request?.payment?.amount?.total ?? 0,
      currency: payment?.amount?.currency ?? data.request?.payment?.amount?.currency ?? "",
      authorization: payment?.authorization ?? "",
      internalReference: payment?.internalReference ?? "",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to read the PlacetoPay session: ${message}` };
  }
}

export async function getSessionStep(
  input: GetSessionInput
): Promise<GetSessionResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
getSessionStep.maxRetries = 0;

export const _integrationType = "placetopay";
