import type { PlanLimits } from "./plans";

/**
 * Decisiones puras del plan: sin base, sin red. Así se pueden probar enteras y
 * la parte que toca la base queda como una cáscara fina.
 */
export type Allowance = { ok: true } | { ok: false; error: string };

export type AllowanceInput = {
  limits: PlanLimits | null;
  enforced: boolean;
  status: string;
  used: number;
};

function overLimit(used: number, max: number | null) {
  return max != null && used >= max;
}

const CANCELED: Allowance = {
  ok: false,
  error:
    "La suscripción de la empresa está cancelada. No se ejecutó nada: reactivá el plan desde Plan y facturación.",
};

export function decideRun({
  limits,
  enforced,
  status,
  used,
}: AllowanceInput): Allowance {
  if (!(enforced && limits)) {
    return { ok: true };
  }
  if (status === "canceled") {
    return CANCELED;
  }
  if (overLimit(used, limits.maxExecutionsPerMonth)) {
    return {
      ok: false,
      error: `La empresa llegó a las ${limits.maxExecutionsPerMonth} ejecuciones del mes de su plan. No se ejecutó nada: cambiá de plan o esperá el próximo mes.`,
    };
  }
  return { ok: true };
}

export function decideActivation({
  limits,
  enforced,
  status,
  used,
}: AllowanceInput): Allowance {
  if (!(enforced && limits)) {
    return { ok: true };
  }
  if (status === "canceled") {
    return {
      ok: false,
      error:
        "La suscripción de la empresa está cancelada. No se puede activar un workflow.",
    };
  }
  if (overLimit(used, limits.maxActiveWorkflows)) {
    return {
      ok: false,
      error: `El plan de la empresa permite ${limits.maxActiveWorkflows} workflows activos. Pausá uno o cambiá de plan.`,
    };
  }
  return { ok: true };
}

export function decideUser({
  limits,
  enforced,
  used,
}: AllowanceInput): Allowance {
  if (!(enforced && limits)) {
    return { ok: true };
  }
  if (overLimit(used, limits.maxUsers)) {
    return {
      ok: false,
      error: `El plan de la empresa permite ${limits.maxUsers} usuarios. Cambiá de plan para sumar más.`,
    };
  }
  return { ok: true };
}
