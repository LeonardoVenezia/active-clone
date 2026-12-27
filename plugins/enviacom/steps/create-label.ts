import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  buildAddress,
  buildPackage,
  enviaRequest,
  hasEnviacomCredentials,
  NOT_CONFIGURED_ERROR,
  parseLabels,
  validateAddress,
  type EnviaLabel,
} from "../api";
import type { EnviacomCredentials } from "../credentials";

type CreateLabelResult =
  | { success: true; data: { labels: EnviaLabel[]; count: number } }
  | { success: false; error: { message: string } };

export type CreateLabelCoreInput = {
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
  service?: string;
  printFormat?: string;
  printSize?: string;
};
export type CreateLabelInput = StepInput &
  CreateLabelCoreInput & { integrationId?: string };

async function stepHandler(
  input: CreateLabelCoreInput,
  credentials: EnviacomCredentials
): Promise<CreateLabelResult> {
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
  const service = (input.service ?? "").trim();
  if (!(carrier && service)) {
    return {
      success: false,
      error: {
        message: "Faltan la paqueteria y el servicio que devolvio la cotizacion",
      },
    };
  }
  // Envia exige settings y distingue mayusculas: PDF, no pdf.
  const printFormat = (input.printFormat ?? "").trim() || "PDF";
  const printSize = (input.printSize ?? "").trim() || "STOCK_4X6";

  try {
    const raw = await enviaRequest(credentials, "/ship/generate/", {
      origin,
      destination,
      packages: [pkg],
      shipment: { type: 1, carrier, service },
      settings: { printFormat, printSize },
    });
    const labels = parseLabels(raw);
    return { success: true, data: { labels, count: labels.length } };
  } catch (error) {
    return {
      success: false,
      error: {
        message: `No se pudo generar la guia: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export async function createLabelStep(
  input: CreateLabelInput
): Promise<CreateLabelResult> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as EnviacomCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createLabelStep.maxRetries = 0;

export const _integrationType = "enviacom";
