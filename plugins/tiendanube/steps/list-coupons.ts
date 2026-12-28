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

type Coupon = {
  id: number;
  code: string;
  type: string;
  value: string;
  valid: boolean;
  startDate: string;
  endDate: string;
  maxUses: number | null;
  usedCount: number;
};

type RawCoupon = {
  id?: number;
  code?: string;
  type?: string;
  value?: string | number;
  valid?: boolean;
  start_date?: string;
  end_date?: string;
  max_uses?: number | null;
  used_count?: number;
};

type Result =
  | { success: true; count: number; coupons: Coupon[] }
  | { success: false; error: string };

export type ListCouponsInput = StepInput & {
  code?: string;
  valid?: string;
  limit?: string;
  integrationId?: string;
};

function mapCoupon(raw: RawCoupon): Coupon {
  return {
    id: Number(raw.id ?? 0),
    code: String(raw.code ?? ""),
    type: String(raw.type ?? ""),
    value: raw.value === undefined ? "" : String(raw.value),
    valid: raw.valid === true,
    startDate: String(raw.start_date ?? ""),
    endDate: String(raw.end_date ?? ""),
    maxUses: raw.max_uses === undefined ? null : raw.max_uses,
    usedCount: Number(raw.used_count ?? 0),
  };
}

async function stepHandler(
  input: ListCouponsInput,
  credentials: TiendanubeCredentials
): Promise<Result> {
  const storeId = credentials.TIENDANUBE_STORE_ID;
  const accessToken = credentials.TIENDANUBE_ACCESS_TOKEN;
  if (!storeId || !accessToken) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }
  const params = new URLSearchParams();
  const code = (input.code ?? "").trim();
  if (code) {
    params.set("q", code);
  }
  const valid = (input.valid ?? "").trim().toLowerCase();
  if (valid === "true" || valid === "false") {
    params.set("valid", valid);
  }
  const limit = Number(input.limit);
  if (limit > 0) {
    params.set("per_page", String(Math.min(200, Math.floor(limit))));
  }
  const query = params.toString();
  try {
    const response = await fetch(
      storeUrl(storeId, `/coupons${query ? `?${query}` : ""}`),
      { headers: authHeaders(accessToken) }
    );
    if (!response.ok) {
      return { success: false, error: await readTiendanubeError(response, "listar cupones") };
    }
    const data = (await response.json()) as RawCoupon[];
    const coupons = (Array.isArray(data) ? data : []).map(mapCoupon);
    return { success: true, count: coupons.length, coupons };
  } catch (error) {
    return {
      success: false,
      error: `No se pudieron listar los cupones: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function listCouponsStep(input: ListCouponsInput): Promise<Result> {
  "use step";

  const credentials = input.integrationId
    ? ((await fetchCredentials(input.integrationId)) as TiendanubeCredentials)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
listCouponsStep.maxRetries = 0;

export const _integrationType = "tiendanube";
