/**
 * Catalogo de planes. Los valores de aca son SOLO el default que siembra la
 * migracion 0016: la tabla `billing_plans` manda y se puede cambiar por base
 * sin tocar codigo. Precios en centavos de dolar. El anual es 10 meses
 * (dos meses gratis).
 */
export type PlanInterval = "month" | "year";

export type PlanLimits = {
  maxActiveWorkflows: number | null;
  maxUsers: number | null;
  maxExecutionsPerMonth: number | null;
};

export type PlanDefinition = {
  code: string;
  name: string;
  tagline: string;
  monthlyCents: number;
  yearlyCents: number;
  limits: PlanLimits;
  custom: boolean;
  sortOrder: number;
};

export const DEFAULT_PLANS: PlanDefinition[] = [
  {
    code: "base",
    name: "Base",
    tagline: "Para empezar a automatizar",
    monthlyCents: 3900,
    yearlyCents: 39000,
    limits: { maxActiveWorkflows: 3, maxUsers: 3, maxExecutionsPerMonth: 2000 },
    custom: false,
    sortOrder: 1,
  },
  {
    code: "operacion",
    name: "Operacion",
    tagline: "Para una operacion que ya corre sola",
    monthlyCents: 9900,
    yearlyCents: 99000,
    limits: {
      maxActiveWorkflows: 10,
      maxUsers: 10,
      maxExecutionsPerMonth: 10000,
    },
    custom: false,
    sortOrder: 2,
  },
  {
    code: "a-medida",
    name: "A medida",
    tagline: "Acordado con nosotros",
    monthlyCents: 24900,
    yearlyCents: 249000,
    limits: {
      maxActiveWorkflows: null,
      maxUsers: null,
      maxExecutionsPerMonth: null,
    },
    custom: true,
    sortOrder: 3,
  },
];

export function defaultPlan(code: string): PlanDefinition | null {
  return DEFAULT_PLANS.find((plan) => plan.code === code) || null;
}

function pickLimit(raw: Record<string, unknown>, key: keyof PlanLimits) {
  const entry = raw[key];
  if (entry === null || entry === undefined) return null;
  if (typeof entry === "number" && Number.isFinite(entry) && entry >= 0) {
    return Math.floor(entry);
  }
  return null;
}

export function normalizeLimits(value: unknown): PlanLimits | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  return {
    maxActiveWorkflows: pickLimit(raw, "maxActiveWorkflows"),
    maxUsers: pickLimit(raw, "maxUsers"),
    maxExecutionsPerMonth: pickLimit(raw, "maxExecutionsPerMonth"),
  };
}

export function formatUsd(cents: number): string {
  return `US$ ${Math.round(cents / 100)}`;
}
