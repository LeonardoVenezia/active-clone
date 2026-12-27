import "server-only";

// POST /api/session on PlacetoPay Checkout, following the official Node SDK
// (placetopay-org/sdk-placetopay-node, MIT).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { PlacetoPayCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  buildAuth,
  readPlacetoPayError,
  resolveBaseUrl,
} from "./shared";

type CreateSessionResult =
  | {
      success: true;
      requestId: number;
      processUrl: string;
      status: string;
    }
  | { success: false; error: string };

export type CreateSessionCoreInput = {
  reference: string;
  description: string;
  amount: string;
  currency?: string;
  urlReturn?: string;
  urlNotification?: string;
  buyerEmail?: string;
  buyerName?: string;
  expirationMinutes?: string;
};

export type CreateSessionInput = StepInput &
  CreateSessionCoreInput & {
    integrationId?: string;
  };

const HTTPS_REGEX = /^https:\/\//i;

function validate(input: CreateSessionCoreInput): string | null {
  if (!input.reference?.toString().trim()) {
    return "Reference is required";
  }
  if (!input.description?.toString().trim()) {
    return "Description is required";
  }
  const amount = Number(input.amount);
  if (!(Number.isFinite(amount) && amount > 0)) {
    return "Amount must be a number greater than 0";
  }
  for (const [label, value] of [
    ["Return URL", input.urlReturn],
    ["Notification URL", input.urlNotification],
  ] as const) {
    const clean = value?.toString().trim();
    if (clean && !HTTPS_REGEX.test(clean)) {
      return `${label} must start with https://`;
    }
  }
  return null;
}

async function stepHandler(
  input: CreateSessionCoreInput,
  credentials: PlacetoPayCredentials
): Promise<CreateSessionResult> {
  const login = credentials.PLACETOPAY_LOGIN;
  const secretKey = credentials.PLACETOPAY_SECRET_KEY;

  if (!(login && secretKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const validationError = validate(input);
  if (validationError) {
    return { success: false, error: validationError };
  }

  const baseUrl = resolveBaseUrl(credentials.PLACETOPAY_ENVIRONMENT);
  const minutes = Number(input.expirationMinutes);
  const expiration =
    Number.isFinite(minutes) && minutes > 0
      ? new Date(Date.now() + minutes * 60_000).toISOString()
      : new Date(Date.now() + 60 * 60_000).toISOString();

  const buyer: Record<string, string> = {};
  const email = input.buyerEmail?.toString().trim();
  if (email) {
    buyer.email = email;
  }
  const name = input.buyerName?.toString().trim();
  if (name) {
    buyer.name = name;
  }

  const body: Record<string, unknown> = {
    auth: await buildAuth(login, secretKey),
    payment: {
      reference: input.reference.toString().trim(),
      description: input.description.toString().trim(),
      amount: {
        currency: input.currency?.toString().trim() || "COP",
        total: Number(input.amount),
      },
    },
    expiration,
  };

  if (Object.keys(buyer).length > 0) {
    body.payment = { ...(body.payment as object), buyer };
  }
  const urlReturn = input.urlReturn?.toString().trim();
  const urlNotification = input.urlNotification?.toString().trim();
  if (urlReturn) {
    body.returnUrl = urlReturn;
  }
  if (urlNotification) {
    body.notificationUrl = urlNotification;
  }

  try {
    const response = await fetch(`${baseUrl}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      return {
        success: false,
        error: await readPlacetoPayError(response, "Failed to create the PlacetoPay session"),
      };
    }

    const data = (await response.json()) as {
      requestId?: number;
      processUrl?: string;
      status?: { status?: string };
    };

    if (!(data.requestId && data.processUrl)) {
      return {
        success: false,
        error: "PlacetoPay answered without a requestId or a processUrl",
      };
    }

    return {
      success: true,
      requestId: data.requestId,
      processUrl: data.processUrl,
      status: data.status?.status ?? "",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to create the PlacetoPay session: ${message}` };
  }
}

export async function createSessionStep(
  input: CreateSessionInput
): Promise<CreateSessionResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createSessionStep.maxRetries = 0;

export const _integrationType = "placetopay";
