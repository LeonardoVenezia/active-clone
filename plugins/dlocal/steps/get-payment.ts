import "server-only";

// dLocal: read a payment by id. A GET is signed over the same concatenation,
// with an empty body.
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

type GetPaymentResult =
  | {
      success: true;
      id: string;
      status: string;
      statusDetail: string;
      amount: number;
      currency: string;
      orderId: string;
      statusCode: string;
      statusMessage: string;
    }
  | { success: false; error: string };

export type GetPaymentCoreInput = { paymentId: string };

export type GetPaymentInput = StepInput &
  GetPaymentCoreInput & { integrationId?: string };

async function stepHandler(
  input: GetPaymentCoreInput,
  credentials: DlocalCredentials
): Promise<GetPaymentResult> {
  const login = credentials.DLOCAL_LOGIN;
  const transKey = credentials.DLOCAL_TRANS_KEY;
  const secretKey = credentials.DLOCAL_SECRET_KEY;

  if (!(login && transKey && secretKey)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const paymentId = input.paymentId?.toString().trim();
  if (!paymentId) {
    return { success: false, error: "The payment id is required" };
  }

  const date = formatDate();
  const signature = await signRequest(login, date, secretKey, "");
  const baseUrl = resolveBaseUrl(credentials.DLOCAL_ENVIRONMENT);

  try {
    const response = await fetch(`${baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
      method: "GET",
      headers: signedHeaders(login, transKey, date, signature),
    });

    if (!response.ok) {
      return { success: false, error: await readDlocalError(response, "Failed to read the dLocal payment") };
    }

    const payment = (await response.json()) as {
      id?: string;
      status?: string;
      status_detail?: string;
      amount?: number;
      currency?: string;
      order_id?: string;
      status_code?: string;
      status_message?: string;
    };

    return {
      success: true,
      id: payment.id ?? paymentId,
      status: payment.status ?? "",
      statusDetail: payment.status_detail ?? "",
      amount: payment.amount ?? 0,
      currency: payment.currency ?? "",
      orderId: payment.order_id ?? "",
      statusCode: payment.status_code ?? "",
      statusMessage: payment.status_message ?? "",
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function getPaymentStep(
  input: GetPaymentInput
): Promise<GetPaymentResult> {
  "use step";
  return withStepLogging(input, async () => {
    const credentials = input.integrationId
      ? await fetchCredentials(input.integrationId)
      : {};
    return stepHandler(input, credentials);
  });
}

export const getPaymentCore = stepHandler;
