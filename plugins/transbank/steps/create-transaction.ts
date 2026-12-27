import "server-only";

// Request shape from the official Node SDK
// (TransbankDevelopers/transbank-sdk-nodejs, BSD-3-Clause),
// lib/transbank/webpay/webpay_plus/requests/create_request.ts.

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { TransbankCredentials } from "../credentials";
import {
  BUY_ORDER_MAX_LENGTH,
  NOT_CONFIGURED_ERROR,
  RETURN_URL_MAX_LENGTH,
  SESSION_ID_MAX_LENGTH,
  WEBPAY_ENDPOINT,
  buildHeaders,
  readTransbankError,
  resolveHost,
} from "./shared";

type CreateTransactionResult =
  | { success: true; token: string; url: string; buyOrder: string }
  | { success: false; error: string };

export type CreateTransactionCoreInput = {
  buyOrder: string;
  sessionId: string;
  amount: string;
  returnUrl: string;
};

export type CreateTransactionInput = StepInput &
  CreateTransactionCoreInput & {
    integrationId?: string;
  };

const HTTPS_REGEX = /^https:\/\//i;

function validate(input: CreateTransactionCoreInput): string | null {
  const buyOrder = input.buyOrder?.toString().trim();
  if (!buyOrder) {
    return "Buy order is required";
  }
  if (buyOrder.length > BUY_ORDER_MAX_LENGTH) {
    return `Buy order must be ${BUY_ORDER_MAX_LENGTH} characters or less`;
  }
  const sessionId = input.sessionId?.toString().trim();
  if (!sessionId) {
    return "Session ID is required";
  }
  if (sessionId.length > SESSION_ID_MAX_LENGTH) {
    return `Session ID must be ${SESSION_ID_MAX_LENGTH} characters or less`;
  }
  const amount = Number(input.amount);
  if (!(Number.isFinite(amount) && amount > 0)) {
    return "Amount must be a number greater than 0";
  }
  const returnUrl = input.returnUrl?.toString().trim();
  if (!returnUrl || !HTTPS_REGEX.test(returnUrl)) {
    return "Return URL must start with https://";
  }
  if (returnUrl.length > RETURN_URL_MAX_LENGTH) {
    return `Return URL must be ${RETURN_URL_MAX_LENGTH} characters or less`;
  }
  return null;
}

async function stepHandler(
  input: CreateTransactionCoreInput,
  credentials: TransbankCredentials
): Promise<CreateTransactionResult> {
  const commerceCode = credentials.TRANSBANK_COMMERCE_CODE;
  const apiKey = credentials.TRANSBANK_API_KEY;

  if (!(commerceCode && apiKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const validationError = validate(input);
  if (validationError) {
    return { success: false, error: validationError };
  }

  const host = resolveHost(credentials.TRANSBANK_ENVIRONMENT);

  try {
    const response = await fetch(`${host}${WEBPAY_ENDPOINT}/transactions`, {
      method: "POST",
      headers: buildHeaders(commerceCode, apiKey),
      body: JSON.stringify({
        buy_order: input.buyOrder.toString().trim(),
        session_id: input.sessionId.toString().trim(),
        amount: Math.round(Number(input.amount)),
        return_url: input.returnUrl.toString().trim(),
      }),
    });

    if (!response.ok) {
      return {
        success: false,
        error: await readTransbankError(response, "Failed to create the Webpay transaction"),
      };
    }

    const data = (await response.json()) as { token?: string; url?: string };
    if (!(data.token && data.url)) {
      return {
        success: false,
        error: "Webpay answered without a token or a payment URL",
      };
    }

    return {
      success: true,
      token: data.token,
      url: data.url,
      buyOrder: input.buyOrder.toString().trim(),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to create the Webpay transaction: ${message}` };
  }
}

export async function createTransactionStep(
  input: CreateTransactionInput
): Promise<CreateTransactionResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createTransactionStep.maxRetries = 0;

export const _integrationType = "transbank";
