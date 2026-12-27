import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  hasPaypalCredentials,
  NOT_CONFIGURED_ERROR,
  parseRefund,
  paypalRequest,
  type PaypalRefund,
} from "../api";
import type { PaypalCredentials } from "../credentials";

type RefundCaptureResult =
  | { success: true; data: PaypalRefund }
  | { success: false; error: { message: string } };

export type RefundCaptureInput = StepInput & {
  captureId?: string;
  integrationId?: string;
};

async function stepHandler(
  input: RefundCaptureInput,
  credentials: PaypalCredentials
): Promise<RefundCaptureResult> {
  if (!hasPaypalCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const captureId = (input.captureId ?? "").trim();
  if (!captureId) {
    return {
      success: false,
      error: { message: "Falta el id de la captura (sale en la orden capturada)" },
    };
  }
  try {
    // Sin cuerpo, PayPal devuelve el total de la captura.
    const raw = await paypalRequest(
      credentials,
      `/v2/payments/captures/${encodeURIComponent(captureId)}/refund`,
      { method: "POST", body: {} }
    );
    return { success: true, data: parseRefund(raw) };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo reembolsar: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function refundCaptureStep(
  input: RefundCaptureInput
): Promise<RefundCaptureResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as PaypalCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
refundCaptureStep.maxRetries = 0;

export const _integrationType = "paypal";
