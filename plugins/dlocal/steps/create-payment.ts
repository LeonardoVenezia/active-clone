import "server-only";

// dLocal Payins v2.1: create a payment. Every call is signed with the merchant
// secret key (hex HMAC-SHA256 of login + date + body).
import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { DlocalCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  formatDate,
  readDlocalError,
  resolveBaseUrl,
  signRequest,
  signedHeaders,
} from "./shared";

type CreatePaymentResult =
  | {
      success: true;
      id: string;
      status: string;
      statusDetail: string;
      redirectUrl: string;
      amount: number;
      currency: string;
      orderId: string;
    }
  | { success: false; error: string };

export type CreatePaymentCoreInput = {
  amount: string;
  currency: string;
  country: string;
  paymentMethodId: string;
  paymentMethodFlow: string;
  orderId: string;
  payerName: string;
  payerEmail: string;
  payerDocument?: string;
  description?: string;
  notificationUrl?: string;
  callbackUrl?: string;
};

export type CreatePaymentInput = StepInput &
  CreatePaymentCoreInput & {
    integrationId?: string;
  };

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function validate(input: CreatePaymentCoreInput): string | null {
  const amount = Number(input.amount?.toString().trim());
  if (!(Number.isFinite(amount) && amount > 0)) {
    return "Amount must be a number greater than 0";
  }
  for (const [label, value] of [
    ["Currency", input.currency],
    ["Country", input.country],
    ["Payment method id", input.paymentMethodId],
    ["Payment method flow", input.paymentMethodFlow],
    ["Order id", input.orderId],
    ["Payer name", input.payerName],
    ["Payer email", input.payerEmail],
  ] as const) {
    if (!value?.toString().trim()) {
      return `${label} is required`;
    }
  }
  if (!EMAIL_REGEX.test(input.payerEmail.toString().trim())) {
    return "Payer email is not a valid email";
  }
  const flow = input.paymentMethodFlow.toString().trim().toUpperCase();
  if (flow !== "DIRECT" && flow !== "REDIRECT") {
    return "Payment method flow must be DIRECT or REDIRECT";
  }
  return null;
}

async function stepHandler(
  input: CreatePaymentCoreInput,
  credentials: DlocalCredentials
): Promise<CreatePaymentResult> {
  const login = credentials.DLOCAL_LOGIN;
  const transKey = credentials.DLOCAL_TRANS_KEY;
  const secretKey = credentials.DLOCAL_SECRET_KEY;

  if (!(login && transKey && secretKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const validationError = validate(input);
  if (validationError) {
    return { success: false, error: validationError };
  }

  const document = input.payerDocument?.toString().trim();
  const body = JSON.stringify({
    amount: Number(input.amount.toString().trim()),
    currency: input.currency.toString().trim().toUpperCase(),
    country: input.country.toString().trim().toUpperCase(),
    payment_method_id: input.paymentMethodId.toString().trim(),
    payment_method_flow: input.paymentMethodFlow.toString().trim().toUpperCase(),
    order_id: input.orderId.toString().trim(),
    ...(input.description ? { description: input.description.toString().trim() } : {}),
    ...(input.notificationUrl ? { notification_url: input.notificationUrl.toString().trim() } : {}),
    ...(input.callbackUrl ? { callback_url: input.callbackUrl.toString().trim() } : {}),
    payer: {
      name: input.payerName.toString().trim(),
      email: input.payerEmail.toString().trim(),
      ...(document ? { document } : {}),
    },
  });

  const date = formatDate();
  const signature = await signRequest(login, date, secretKey, body);
  const baseUrl = resolveBaseUrl(credentials.DLOCAL_ENVIRONMENT);

  try {
    const response = await fetch(`${baseUrl}/payments`, {
      method: "POST",
      headers: signedHeaders(login, transKey, date, signature),
      body,
    });

    if (!response.ok) {
      return { success: false, error: await readDlocalError(response, "Failed to create the dLocal payment") };
    }

    const payment = (await response.json()) as {
      id?: string;
      status?: string;
      status_detail?: string;
      redirect_url?: string;
      amount?: number;
      currency?: string;
      order_id?: string;
    };

    return {
      success: true,
      id: payment.id ?? "",
      status: payment.status ?? "",
      statusDetail: payment.status_detail ?? "",
      redirectUrl: payment.redirect_url ?? "",
      amount: payment.amount ?? Number(input.amount),
      currency: payment.currency ?? input.currency.toString().trim().toUpperCase(),
      orderId: payment.order_id ?? input.orderId.toString().trim(),
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function createPaymentStep(
  input: CreatePaymentInput
): Promise<CreatePaymentResult> {
  "use step";
  return withStepLogging(input, async () => {
    const credentials = input.integrationId
      ? await fetchCredentials(input.integrationId)
      : {};
    return stepHandler(input, credentials);
  });
}

export const createPaymentCore = stepHandler;
