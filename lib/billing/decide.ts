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
  /** Fin del período pago actual, para el período de gracia de past_due. */
  periodEnd?: Date | string | null;
  now?: Date;
};

/** Días que se le dan a una empresa con pago fallido antes de cortarle todo. */
export const PAST_DUE_GRACE_DAYS = 7;

function overLimit(used: number, max: number | null) {
  return max != null && used >= max;
}

function pastDueExpired(input: AllowanceInput): boolean {
  if (!input.periodEnd) {
    return false;
  }
  const end = new Date(input.periodEnd).getTime();
  if (!Number.isFinite(end)) {
    return false;
  }
  const now = (input.now ?? new Date()).getTime();
  return now > end + PAST_DUE_GRACE_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Un estado que no permite operar. canceled y paused cortan en el momento;
 * past_due sigue funcionando hasta el fin del período más la gracia.
 */
export function statusBlock(status: string, input: AllowanceInput): Allowance {
  if (status === "canceled") {
    return {
      ok: false,
      error:
        "La suscripción de la empresa está cancelada. Reactivá el plan desde Plan y facturación.",
    };
  }
  if (status === "paused") {
    return {
      ok: false,
      error:
        "La suscripción de la empresa está pausada. Reanudala desde Plan y facturación.",
    };
  }
  if (status === "past_due" && pastDueExpired(input)) {
    return {
      ok: false,
      error:
        "La empresa tiene un pago pendiente vencido. Regularizá el pago desde Plan y facturación.",
    };
  }
  return { ok: true };
}

export function decideRun(input: AllowanceInput): Allowance {
  if (!(input.enforced && input.limits)) {
    return { ok: true };
  }
  const state = statusBlock(input.status, input);
  if (!state.ok) {
    return state;
  }
  if (overLimit(input.used, input.limits.maxExecutionsPerMonth)) {
    return {
      ok: false,
      error: `La empresa llegó a las ${input.limits.maxExecutionsPerMonth} ejecuciones del mes de su plan. No se ejecutó nada: subí de plan o esperá el próximo mes.`,
    };
  }
  return { ok: true };
}

export function decideActivation(input: AllowanceInput): Allowance {
  if (!(input.enforced && input.limits)) {
    return { ok: true };
  }
  const state = statusBlock(input.status, input);
  if (!state.ok) {
    return {
      ok: false,
      error: `${state.error} No se puede activar un workflow.`,
    };
  }
  if (overLimit(input.used, input.limits.maxActiveWorkflows)) {
    return {
      ok: false,
      error: `El plan de la empresa permite ${input.limits.maxActiveWorkflows} workflows activos. Pausá uno o subí de plan.`,
    };
  }
  return { ok: true };
}

export function decideUser(input: AllowanceInput): Allowance {
  if (!(input.enforced && input.limits)) {
    return { ok: true };
  }
  const state = statusBlock(input.status, input);
  if (!state.ok) {
    return { ok: false, error: `${state.error} No se pueden sumar usuarios.` };
  }
  if (overLimit(input.used, input.limits.maxUsers)) {
    return {
      ok: false,
      error: `El plan de la empresa permite ${input.limits.maxUsers} usuarios. Subí de plan para sumar más.`,
    };
  }
  return { ok: true };
}
