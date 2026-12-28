import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import {
  authHeaders,
  NOT_CONFIGURED_ERROR,
  readTiendanubeError,
  storeUrl,
} from "../api";
import type { TiendanubeCredentials } from "../credentials";
import { buildCoupon, type CouponInput } from "../api";

type Result =
  | { success: true; id: number; code: string; type: string; value: string }
  | { success: false; error: string };

export type CreateCouponInput = StepInput &
  CouponInput & {
  code?: string;
  type?: string;
  value?: string;
  startDate?: string;
  endDate?: string;
  maxUses?: string;
  minPrice?: string;
  includesShipping?: string;
  integrationId?: string;
};

async function stepHandler(
  input: CreateCouponInput,
  credentials: TiendanubeCredentials
): Promise<Result> {
  const storeId = credentials.TIENDANUBE_STORE_ID;
  const accessToken = credentials.TIENDANUBE_ACCESS_TOKEN;
  if (!storeId || !accessToken) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const built = buildCoupon(input);
  if ("error" in built) {
    return { success: false, error: built.error };
  }
  try {
    const response = await fetch(storeUrl(storeId, "/coupons"), {
      method: "POST",
      headers: authHeaders(accessToken),
      body: JSON.stringify(built.body),
    });
    if (!response.ok) {
      return { success: false, error: await readTiendanubeError(response, "crear cupon") };
    }
    const data = (await response.json()) as {
      id?: number;
      code?: string;
      type?: string;
      value?: string | number;
    };
    return {
      success: true,
      id: Number(data.id ?? 0),
      code: String(data.code ?? ""),
      type: String(data.type ?? ""),
      value: data.value === undefined ? "" : String(data.value),
    };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo crear el cupon: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function createCouponStep(
  input: CreateCouponInput
): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as TiendanubeCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createCouponStep.maxRetries = 0;

export const _integrationType = "tiendanube";
