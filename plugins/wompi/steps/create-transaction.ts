import "server-only";

import crypto from "node:crypto";
import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { WompiCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  type TransactionResult,
  buildHeaders,
  parseTransaction,
  readWompiError,
  resolveBaseUrl,
} from "./shared";

type CreateTransactionResult =
  | ({ success: true } & TransactionResult)
  | { success: false; error: string };

export type CreateTransactionCoreInput = {
  reference: string;
  amountInCents: string;
  currency?: string;
  customerEmail: string;
  cardToken: string;
  installments?: string;
};

export type CreateTransactionInput = StepInput &
  CreateTransactionCoreInput & {
    integrationId?: string;
  };

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Integrity signature: sha256(reference + amount + currency + secret), hex. */
export function integritySignature(
  reference: string,
  amountInCents: number,
  currency: string,
  secret: string
): string {
  return crypto
    .createHash("sha256")
    .update(`${reference}${amountInCents}${currency}${secret}`)
    .digest("hex");
}

async function stepHandler(
  input: CreateTransactionCoreInput,
  credentials: WompiCredentials
): Promise<CreateTransactionResult> {
  const privateKey = credentials.WOMPI_PRIVATE_KEY;
  const integritySecret = credentials.WOMPI_INTEGRITY_SECRET;

  if (!(privateKey && integritySecret)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const reference = input.reference?.toString().trim();
  if (!reference) {
    return { success: false, error: "Reference is required" };
  }
  const amount = Number(input.amountInCents);
  if (!(Number.isInteger(amount) && amount > 0)) {
    return { success: false, error: "Amount in cents must be a whole number greater than 0" };
  }
  const email = input.customerEmail?.toString().trim();
  if (!(email && EMAIL_REGEX.test(email))) {
    return { success: false, error: "A valid customer email is required" };
  }
  const cardToken = input.cardToken?.toString().trim();
  if (!cardToken) {
    return { success: false, error: "The card token from Wompi Checkout is required" };
  }

  const currency = input.currency?.toString().trim() || "COP";
  const installments = Number(input.installments);

  const body = {
    amount_in_cents: amount,
    currency,
    customer_email: email,
    reference,
    payment_method: {
      type: "CARD",
      token: cardToken,
      installments: Number.isInteger(installments) && installments > 0 ? installments : 1,
    },
    signature: {
      integrity: integritySignature(reference, amount, currency, integritySecret),
    },
  };

  try {
    const response = await fetch(
      `${resolveBaseUrl(credentials.WOMPI_ENVIRONMENT)}/transactions`,
      {
        method: "POST",
        headers: buildHeaders(privateKey),
        body: JSON.stringify(body),
      }
    );

    if (!response.ok) {
      return {
        success: false,
        error: await readWompiError(response, "Failed to create the Wompi transaction"),
      };
    }

    return { success: true, ...parseTransaction(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to create the Wompi transaction: ${message}` };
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

export const _integrationType = "wompi";
