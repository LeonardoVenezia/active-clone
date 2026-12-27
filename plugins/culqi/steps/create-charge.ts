import "server-only";

// POST /v2/charges, shape from docs.culqi.com (cargos únicos).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { CulqiCredentials } from "../credentials";
import {
  CULQI_API_URL,
  type ChargeResult,
  NOT_CONFIGURED_ERROR,
  buildHeaders,
  parseCharge,
  readCulqiError,
} from "./shared";

type CreateChargeResult =
  | ({ success: true } & ChargeResult)
  | { success: false; error: string };

export type CreateChargeCoreInput = {
  amountInCents: string;
  email: string;
  sourceId: string;
  currencyCode?: string;
  description?: string;
};

export type CreateChargeInput = StepInput &
  CreateChargeCoreInput & {
    integrationId?: string;
  };

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function validate(input: CreateChargeCoreInput): string | null {
  const amount = Number(input.amountInCents);
  if (!(Number.isInteger(amount) && amount > 0)) {
    return "Amount in cents must be a whole number greater than 0";
  }
  const email = input.email?.toString().trim();
  if (!(email && EMAIL_REGEX.test(email))) {
    return "A valid customer email is required";
  }
  if (!input.sourceId?.toString().trim()) {
    return "The source id (the card token from Culqi Checkout) is required";
  }
  return null;
}

async function stepHandler(
  input: CreateChargeCoreInput,
  credentials: CulqiCredentials
): Promise<CreateChargeResult> {
  const privateKey = credentials.CULQI_PRIVATE_KEY;
  if (!privateKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const validationError = validate(input);
  if (validationError) {
    return { success: false, error: validationError };
  }

  const body: Record<string, unknown> = {
    amount: Number(input.amountInCents),
    currency_code: input.currencyCode?.toString().trim() || "PEN",
    email: input.email.toString().trim(),
    source_id: input.sourceId.toString().trim(),
  };
  const description = input.description?.toString().trim();
  if (description) {
    body.description = description.slice(0, 80);
  }

  try {
    const response = await fetch(`${CULQI_API_URL}/charges`, {
      method: "POST",
      headers: buildHeaders(privateKey),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      return {
        success: false,
        error: await readCulqiError(response, "Failed to create the Culqi charge"),
      };
    }

    return { success: true, ...parseCharge(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to create the Culqi charge: ${message}` };
  }
}

export async function createChargeStep(
  input: CreateChargeInput
): Promise<CreateChargeResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createChargeStep.maxRetries = 0;

export const _integrationType = "culqi";
