import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { enviaRequest, hasEnviacomCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { EnviacomCredentials } from "../credentials";

type CancelShipmentResult =
  | {
      success: true;
      data: {
        carrier: string;
        trackingNumber: string;
        refundedAmount: number;
        balanceReturned: boolean;
        balanceReturnDate: string;
      };
    }
  | { success: false; error: { message: string } };

export type CancelShipmentCoreInput = {
  carrier: string;
  trackingNumber: string;
};
export type CancelShipmentInput = StepInput &
  CancelShipmentCoreInput & { integrationId?: string };

async function stepHandler(
  input: CancelShipmentCoreInput,
  credentials: EnviacomCredentials
): Promise<CancelShipmentResult> {
  if (!hasEnviacomCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const carrier = (input.carrier ?? "").trim().toLowerCase();
  const trackingNumber = (input.trackingNumber ?? "").trim();
  if (!(carrier && trackingNumber)) {
    return {
      success: false,
      error: { message: "Faltan la paqueteria o el numero de rastreo" },
    };
  }

  try {
    const raw = (await enviaRequest(credentials, "/ship/cancel/", {
      carrier,
      trackingNumber,
    })) as { data?: Array<Record<string, unknown>> };
    const first = Array.isArray(raw.data) ? raw.data[0] : undefined;
    const refunded = Number(first?.refundedAmount);
    return {
      success: true,
      data: {
        carrier,
        trackingNumber,
        refundedAmount: Number.isFinite(refunded) ? refunded : 0,
        balanceReturned: first?.balanceReturned === true,
        balanceReturnDate:
          typeof first?.balanceReturnDate === "string" ? first.balanceReturnDate : "",
      },
    };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo cancelar: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function cancelShipmentStep(
  input: CancelShipmentInput
): Promise<CancelShipmentResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as EnviacomCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
cancelShipmentStep.maxRetries = 0;

export const _integrationType = "enviacom";
