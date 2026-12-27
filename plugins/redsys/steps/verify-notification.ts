import "server-only";

// Verifies the notification Redsys posts back to the merchant URL, the same way
// redsys-easy does (MIT, javiertury/redsys-easy).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { RedsysCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  decodeMerchantParameters,
  signaturesMatch,
  signSha256,
} from "./shared";

type VerifyNotificationResult =
  | {
      success: true;
      valid: boolean;
      order: string;
      amountInCents: number;
      responseCode: number;
      authorized: boolean;
      authorizationCode: string;
      cardNumber: string;
      errorCode: string;
    }
  | { success: false; error: string };

export type VerifyNotificationInput = StepInput & {
  merchantParameters: string;
  signature: string;
  integrationId?: string;
};

async function stepHandler(
  input: VerifyNotificationInput,
  credentials: RedsysCredentials
): Promise<VerifyNotificationResult> {
  const secretKey = credentials.REDSYS_SECRET_KEY;
  if (!secretKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const parameters = input.merchantParameters?.toString().trim();
  const signature = input.signature?.toString().trim();
  if (!(parameters && signature)) {
    return {
      success: false,
      error: "Both Ds_MerchantParameters and Ds_Signature are required",
    };
  }

// Verifies the notification Redsys posts back to the merchant URL, the same way
// redsys-easy does (MIT, javiertury/redsys-easy).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { RedsysCredentials } from "../credentials";
import {
  NOT_CONFIGURED_ERROR,
  decodeMerchantParameters,
  signaturesMatch,
  signSha256,
} from "./shared";

type VerifyNotificationResult =
  | {
      success: true;
      valid: boolean;
      order: string;
      amountInCents: number;
      responseCode: number;
      authorized: boolean;
      authorizationCode: string;
      cardNumber: string;
      errorCode: string;
    }
  | { success: false; error: string };

export type VerifyNotificationInput = StepInput & {
  merchantParameters: string;
  signature: string;
  integrationId?: string;
};

async function stepHandler(
  input: VerifyNotificationInput,
  credentials: RedsysCredentials
): Promise<VerifyNotificationResult> {
  const secretKey = credentials.REDSYS_SECRET_KEY;
  if (!secretKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const parameters = input.merchantParameters?.toString().trim();
  const signature = input.signature?.toString().trim();
  if (!(parameters && signature)) {
    return {
      success: false,
      error: "Both Ds_MerchantParameters and Ds_Signature are required",
    };
  }

  let decoded: Record<string, string>;
  try {
    decoded = decodeMerchantParameters(parameters);
  } catch {
    return {
      success: false,
      error: "Ds_MerchantParameters is not valid base64 JSON",
    };
  }

  const order = decoded.Ds_Order ?? "";
  if (!order) {
    return { success: false, error: "The notification has no Ds_Order" };
  }

  const expected = await signSha256(secretKey, order, parameters);
  const valid = signaturesMatch(expected, signature);
  if (!valid) {
    // Sin firma válida la notificación no es de Redsys. Antes se devolvía igual
    // el estado del pago (authorized, importe, código de respuesta) y un flujo
    // que mirara esos campos seguía adelante con un cobro que no existió.
    return {
      success: false,
      error:
        "La firma de la notificación de Redsys no es válida: no se puede confirmar el pago.",
    };
  }

  return {
    success: true,
    valid: true,
    order,
    amountInCents: Number(decoded.Ds_Amount ?? 0),
    responseCode: Number(decoded.Ds_Response ?? -1),
    authorized: Number(decoded.Ds_Response ?? -1) >= 0 && Number(decoded.Ds_Response ?? -1) <= 99,
    authorizationCode: decoded.Ds_AuthorisationCode ?? "",
    cardNumber: decoded.Ds_Card_Number ?? "",
    errorCode: decoded.Ds_ErrorCode ?? "",
  };
}

export async function verifyNotificationStep(
  input: VerifyNotificationInput
): Promise<VerifyNotificationResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
verifyNotificationStep.maxRetries = 0;

export const _integrationType = "redsys";
