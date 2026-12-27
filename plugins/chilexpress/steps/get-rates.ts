import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { chilexpressRequest, hasChilexpressCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { ChilexpressCredentials } from "../credentials";

type Rate = {
  serviceDescription?: string;
  serviceValue?: number;
  deliveryTime?: number;
  weight?: string;
};

type Response = { data?: { courierServiceOptions?: Rate[]; businessServiceOptions?: Rate[] } };

type Result =
  | { success: true; count: number; options: Rate[]; cheapest: Rate | null }
  | { success: false; error: string };

export type GetRatesInput = StepInput & {
  originCountyCode: string;
  destinationCountyCode: string;
  weightKg: string;
  heightCm: string;
  widthCm: string;
  lengthCm: string;
  declaredWorth?: string;
  rateType?: string;
  integrationId?: string;
};

async function stepHandler(input: GetRatesInput, credentials: ChilexpressCredentials): Promise<Result> {
  if (!hasChilexpressCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  const origin = input.originCountyCode?.toString().trim().toUpperCase();
  const destination = input.destinationCountyCode?.toString().trim().toUpperCase();
  const weight = Number(input.weightKg);
  if (!(origin && destination)) return { success: false, error: "Origin and destination county codes are required" };
  if (!(Number.isFinite(weight) && weight > 0)) return { success: false, error: "Weight must be a number greater than zero" };

  const rateType = input.rateType === "business" ? "business" : "courier";
  const declaredWorth = Number(input.declaredWorth);
  try {
    const data = (await chilexpressRequest(credentials, `/rating/api/v1.0/rates/${rateType}`, {
      originCountyCode: origin,
      destinationCountyCode: destination,
      package: {
        weight,
        height: String(input.heightCm ?? ""),
        width: String(input.widthCm ?? ""),
        length: String(input.lengthCm ?? ""),
      },
      productType: 3,
      contentType: 1,
      declaredworth: Number.isFinite(declaredWorth) ? declaredWorth : 0,
      deliveryTime: 0,
    })) as Response;
    const options = data.data?.courierServiceOptions ?? data.data?.businessServiceOptions ?? [];
    const sorted = [...options].sort((a, b) => (a.serviceValue ?? Infinity) - (b.serviceValue ?? Infinity));
    return { success: true, count: options.length, options, cheapest: sorted[0] ?? null };
  } catch (error) {
    return { success: false, error: `Failed to get rates: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function getRatesStep(input: GetRatesInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
getRatesStep.maxRetries = 0;

export const _integrationType = "chilexpress";
