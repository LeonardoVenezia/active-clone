import { DEFAULT_PLANS, type PlanInterval } from "./plans";

export function paddleEnvironment(): "sandbox" | "production" {
  return process.env.PADDLE_ENVIRONMENT === "production"
    ? "production"
    : "sandbox";
}

export function paddleApiBase(): string {
  return paddleEnvironment() === "production"
    ? "https://api.paddle.com"
    : "https://sandbox-api.paddle.com";
}

export function paddleApiKey(): string | null {
  const key = process.env.PADDLE_API_KEY?.trim();
  return key ? key : null;
}

export function paddleWebhookSecret(): string | null {
  const secret = process.env.PADDLE_WEBHOOK_SECRET?.trim();
  return secret ? secret : null;
}

/** Cobrar de verdad exige clave de API y secreto de webhook. */
export function billingEnabled(): boolean {
  return !!paddleApiKey() && !!paddleWebhookSecret();
}

function priceEnvName(planCode: string, interval: PlanInterval) {
  const suffix = interval === "year" ? "YEARLY" : "MONTHLY";
  return `PADDLE_PRICE_${planCode.replace(/-/g, "_").toUpperCase()}_${suffix}`;
}

export function priceIdFor(
  planCode: string,
  interval: PlanInterval
): string | null {
  const value = process.env[priceEnvName(planCode, interval)]?.trim();
  return value ? value : null;
}

/** Traduce el precio que llega en el webhook a un plan del catalogo. */
export function planForPriceId(priceId: string): {
  planCode: string;
  interval: PlanInterval;
} | null {
  for (const plan of DEFAULT_PLANS) {
    for (const interval of ["month", "year"] as const) {
      if (priceIdFor(plan.code, interval) === priceId) {
        return { planCode: plan.code, interval };
      }
    }
  }
  return null;
}

export function billingAdminEmails(): string[] {
  return (process.env.BILLING_ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isBillingAdmin(email?: string | null): boolean {
  if (!email) {
    return false;
  }
  return billingAdminEmails().includes(email.toLowerCase());
}
