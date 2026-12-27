import "server-only";

// POST /orders, shape from the public OpenAPI spec (conekta/openapi, MIT).

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import type { ConektaCredentials } from "../credentials";
import {
  CONEKTA_API_URL,
  NOT_CONFIGURED_ERROR,
  type OrderResult,
  buildHeaders,
  parseOrder,
  readConektaError,
} from "./shared";

type CreateOrderResult =
  | ({ success: true } & OrderResult)
  | { success: false; error: string };

export type CreateOrderCoreInput = {
  name: string;
  unitPrice: string;
  quantity?: string;
  currency?: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  cardToken?: string;
  paymentType?: string;
};

export type CreateOrderInput = StepInput &
  CreateOrderCoreInput & {
    integrationId?: string;
  };

const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function validate(input: CreateOrderCoreInput): string | null {
  if (!input.name?.toString().trim()) {
    return "The line item name is required";
  }
  const unitPrice = Number(input.unitPrice);
  if (!(Number.isFinite(unitPrice) && unitPrice > 0)) {
    return "Unit price must be a number greater than 0";
  }
  if (!input.customerName?.toString().trim()) {
    return "The customer name is required";
  }
  const email = input.customerEmail?.toString().trim();
  if (!(email && EMAIL_REGEX.test(email))) {
    return "A valid customer email is required";
  }
  const paymentType = input.paymentType?.toString().trim() || "cash";
  if (paymentType === "card" && !input.cardToken?.toString().trim()) {
    return "A card token is required to charge a card; create it with Conekta.js on the client";
  }
  return null;
}

async function stepHandler(
  input: CreateOrderCoreInput,
  credentials: ConektaCredentials
): Promise<CreateOrderResult> {
  const privateKey = credentials.CONEKTA_PRIVATE_KEY;
  if (!privateKey) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const validationError = validate(input);
  if (validationError) {
    return { success: false, error: validationError };
  }

  const paymentType = input.paymentType?.toString().trim() || "cash";
  const paymentMethod: Record<string, string> =
    paymentType === "card"
      ? { type: "card", token_id: input.cardToken?.toString().trim() ?? "" }
      : { type: paymentType };

  const customerInfo: Record<string, string> = {
    name: input.customerName.toString().trim(),
    email: input.customerEmail.toString().trim(),
  };
  const phone = input.customerPhone?.toString().trim();
  if (phone) {
    customerInfo.phone = phone;
  }

  const body = {
    currency: input.currency?.toString().trim() || "MXN",
    line_items: [
      {
        name: input.name.toString().trim(),
        unit_price: Math.round(Number(input.unitPrice) * 100),
        quantity: Number(input.quantity) > 0 ? Number(input.quantity) : 1,
      },
    ],
    customer_info: customerInfo,
    charges: [{ payment_method: paymentMethod }],
  };

  try {
    const response = await fetch(`${CONEKTA_API_URL}/orders`, {
      method: "POST",
      headers: buildHeaders(privateKey),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      return {
        success: false,
        error: await readConektaError(response, "Failed to create the Conekta order"),
      };
    }

    return { success: true, ...parseOrder(await response.json()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: `Failed to create the Conekta order: ${message}` };
  }
}

export async function createOrderStep(
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  "use step";

  const credentials = input.integrationId
    ? await fetchCredentials(input.integrationId)
    : {};

  return withStepLogging(input, () => stepHandler(input, credentials));
}
createOrderStep.maxRetries = 0;

export const _integrationType = "conekta";
