import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildAddress,
  buildPackage,
  enviaRequest,
  hasEnviacomCredentials,
  NOT_CONFIGURED_ERROR,
  parseRates,
  validateAddress,
  type EnviaRate,
} from "../api";
import type { EnviacomCredentials } from "../credentials";

type QuoteRatesResult =
  | {
      success: true;
      data: { rates: EnviaRate[]; count: number; cheapest: EnviaRate | null };
    }
  | { success: false; error: { message: string } };

export type QuoteRatesCoreInput = {
  originName?: string;
  originPhone?: string;
  originStreet?: string;
  originNumber?: string;
  originCity?: string;
  originState?: string;
  originCountry?: string;
  originPostalCode?: string;
  destinationName?: string;
  destinationPhone?: string;
  destinationStreet?: string;
  destinationNumber?: string;
  destinationCity?: string;
  destinationState?: string;
  destinationCountry?: string;
  destinationPostalCode?: string;
  content?: string;
  amount?: string;
  declaredValue?: string;
  weight?: string;
  length?: string;
  width?: string;
  height?: string;
  carrier?: string;
};
export type QuoteRatesInput = StepInput &
  QuoteRatesCoreInput & { integrationId?: string };

async function stepHandler(
  input: QuoteRatesCoreInput,
  credentials: EnviacomCredentials
): Promise<QuoteRatesResult> {
  if (!hasEnviacomCredentials(credentials)) {
    return { success: false, error: { message: NOT_CONFIGURED_ERROR } };
  }
  const origin = buildAddress({
    name: input.originName,
    phone: input.originPhone,
    street: input.originStreet,
    number: input.originNumber,
    city: input.originCity,
    state: input.originState,
    country: input.originCountry,
    postalCode: input.originPostalCode,
  });
  const destination = buildAddress({
    name: input.destinationName,
    phone: input.destinationPhone,
    street: input.destinationStreet,
    number: input.destinationNumber,
    city: input.destinationCity,
    state: input.destinationState,
    country: input.destinationCountry,
    postalCode: input.destinationPostalCode,
  });
  const originProblem = validateAddress(origin);
  if (originProblem) {
    return { success: false, error: { message: `Origen: ${originProblem}` } };
  }
  const destinationProblem = validateAddress(destination);
  if (destinationProblem) {
    return {
      success: false,
      error: { message: `Destino: ${destinationProblem}` },
    };
  }
  const pkg = buildPackage(input);
  if (!pkg) {
    return {
      success: false,
      error: { message: "El peso tiene que ser mayor a 0 y las medidas mayores a 0" },
    };
  }
  const carrier = (input.carrier ?? "").trim().toLowerCase();
  if (!carrier) {
    return {
      success: false,
      error: { message: "Falta la paqueteria (por ejemplo dhl, fedex, estafeta)" },
    };
  }

  try {
    const raw = await enviaRequest(credentials, "/ship/rate/", {
      origin,
      destination,
      packages: [pkg],
      shipment: { type: 1, carrier },
    });
    const rates = parseRates(raw);
    const cheapest = rates.reduce<EnviaRate | null>(
      (best, rate) => (best === null || rate.totalPrice < best.totalPrice ? rate : best),
      null
    );
    return { success: true, data: { rates, count: rates.length, cheapest } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo cotizar: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function quoteRatesStep(
  input: QuoteRatesInput
): Promise<QuoteRatesResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as EnviacomCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
quoteRatesStep.maxRetries = 0;

export const _integrationType = "enviacom";
