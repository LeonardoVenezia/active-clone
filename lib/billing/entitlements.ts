import "server-only";

import { and, count, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db";
import { members, workflows, workflowExecutions } from "@/lib/db/schema";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { getCompanyBilling, findPlan } from "./store";
import type { PlanLimits } from "./plans";

export type CompanyUsage = {
  activeWorkflows: number;
  users: number;
  executionsThisMonth: number;
};

export type Entitlements = {
  organizationId: string;
  planCode: string | null;
  status: string;
  interval: string;
  source: string;
  limits: PlanLimits | null;
  usage: CompanyUsage;
  /** false = la empresa no tiene plan: no se le aplica ningún límite. */
  enforced: boolean;
  blocked: boolean;
};

export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function getCompanyUsage(
  organizationId: string
): Promise<CompanyUsage> {
  try {
    return await countUsage(organizationId);
  } catch {
    // Sin las tablas de billing la app no se bloquea: se cuenta cero.
    return { activeWorkflows: 0, users: 0, executionsThisMonth: 0 };
  }
}

async function countUsage(
  organizationId: string
): Promise<CompanyUsage> {
  const [activeRow] = await db
    .select({ value: count() })
    .from(workflows)
    .innerJoin(
      managementWorkflowScopes,
      eq(managementWorkflowScopes.workflowId, workflows.id)
    )
    .where(
      and(
        eq(managementWorkflowScopes.organizationId, organizationId),
        eq(workflows.active, true)
      )
    );
  const [usersRow] = await db
    .select({ value: count() })
    .from(members)
    .where(eq(members.organizationId, organizationId));
  const [runsRow] = await db
    .select({ value: count() })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .innerJoin(
      managementWorkflowScopes,
      eq(managementWorkflowScopes.workflowId, workflows.id)
    )
    .where(
      and(
        eq(managementWorkflowScopes.organizationId, organizationId),
        gte(workflowExecutions.startedAt, monthStart())
      )
    );
  return {
    activeWorkflows: activeRow?.value ?? 0,
    users: usersRow?.value ?? 0,
    executionsThisMonth: runsRow?.value ?? 0,
  };
}

export async function getEntitlements(
  organizationId: string
): Promise<Entitlements> {
  const subscription = await getCompanyBilling(organizationId);
  const usage = await getCompanyUsage(organizationId);
  if (!subscription) {
    return {
      organizationId,
      planCode: null,
      status: "none",
      interval: "month",
      source: "none",
      limits: null,
      usage,
      enforced: false,
      blocked: false,
    };
  }
  const plan = await findPlan(subscription.planCode);
  const limits =
    (subscription.limitsOverride as PlanLimits | null) || plan?.limits || null;
  return {
    organizationId,
    planCode: subscription.planCode,
    status: subscription.status,
    interval: subscription.interval,
    source: subscription.source,
    limits,
    usage,
    enforced: true,
    blocked: subscription.status === "canceled",
  };
}

export type Allowance = { ok: true } | { ok: false; error: string };

function overLimit(used: number, max: number | null): boolean {
  return max != null && used >= max;
}

export async function organizationForWorkflow(
  workflowId: string
): Promise<string | null> {
  try {
  const [row] = await db
    .select({ organizationId: managementWorkflowScopes.organizationId })
    .from(managementWorkflowScopes)
    .where(eq(managementWorkflowScopes.workflowId, workflowId));
    return row?.organizationId ?? null;
  } catch {
    return null;
  }
}

/** ¿Puede arrancar otra corrida este mes la empresa dueña del workflow? */
export async function canRunWorkflow(
  workflowId: string
): Promise<Allowance> {
  const organizationId = await organizationForWorkflow(workflowId);
  if (!organizationId) return { ok: true };
  const ent = await getEntitlements(organizationId);
  if (!ent.enforced || !ent.limits) return { ok: true };
  if (ent.blocked) {
    return {
      ok: false,
      error:
        "La suscripción de la empresa está cancelada. No se ejecutó nada: reactivá el plan desde Plan y facturación.",
    };
  }
  const max = ent.limits.maxExecutionsPerMonth;
  if (overLimit(ent.usage.executionsThisMonth, max)) {
    return {
      ok: false,
      error: `La empresa llegó a las ${max} ejecuciones del mes de su plan. No se ejecutó nada: cambiá de plan o esperá el próximo mes.`,
    };
  }
  return { ok: true };
}

/** ¿Puede activar (poner en marcha) un workflow más? */
export async function canActivateWorkflow(
  workflowId: string
): Promise<Allowance> {
  const organizationId = await organizationForWorkflow(workflowId);
  if (!organizationId) return { ok: true };
  const ent = await getEntitlements(organizationId);
  if (!ent.enforced || !ent.limits) return { ok: true };
  if (ent.blocked) {
    return {
      ok: false,
      error:
        "La suscripción de la empresa está cancelada. No se puede activar un workflow.",
    };
  }
  const max = ent.limits.maxActiveWorkflows;
  if (overLimit(ent.usage.activeWorkflows, max)) {
    return {
      ok: false,
      error: `El plan de la empresa permite ${max} workflows activos. Pausá uno o cambiá de plan.`,
    };
  }
  return { ok: true };
}

/** ¿Entra un usuario más en la empresa según el plan? */
export async function canAddUser(
  organizationId: string
): Promise<Allowance> {
  const ent = await getEntitlements(organizationId);
  if (!ent.enforced || !ent.limits) return { ok: true };
  const max = ent.limits.maxUsers;
  if (overLimit(ent.usage.users, max)) {
    return {
      ok: false,
      error: `El plan de la empresa permite ${max} usuarios. Cambiá de plan para sumar más.`,
    };
  }
  return { ok: true };
}
