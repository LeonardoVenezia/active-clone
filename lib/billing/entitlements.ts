import "server-only";

import { and, count, eq, gte, inArray, sql } from "drizzle-orm";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { db } from "@/lib/db";
import {
  invitations,
  members,
  workflowExecutions,
  workflows,
} from "@/lib/db/schema";
import {
  type Allowance,
  decideActivation,
  decideRun,
  decideUser,
} from "./decide";
import type { PlanLimits } from "./plans";
import { findPlan, getCompanyBilling } from "./store";

export type { Allowance } from "./decide";

export type CompanyUsage = {
  activeWorkflows: number;
  users: number;
  executionsThisMonth: number;
};

export type Entitlements = {
  organizationId: string;
  planCode: string;
  status: string;
  interval: string;
  source: string;
  limits: PlanLimits | null;
  usage: CompanyUsage;
  enforced: boolean;
  blocked: boolean;
  periodEnd: Date | null;
};

/** Plan que se aplica a una empresa sin suscripción cargada. */
export const DEFAULT_PLAN_CODE = "gratis";

export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * Workflows que cuentan para una empresa: los asignados a ella y los de sus
 * miembros, tengan o no empresa asignada. Un workflow personal no queda fuera
 * de todo tope.
 */
async function workflowIdsFor(organizationId: string) {
  const scoped = await db
    .select({ id: managementWorkflowScopes.workflowId })
    .from(managementWorkflowScopes)
    .where(eq(managementWorkflowScopes.organizationId, organizationId));
  // Los workflows del equipo, más los personales (sin empresa) de sus miembros.
  // Un workflow de otra empresa no cuenta acá.
  const owned = await db
    .select({ id: workflows.id })
    .from(workflows)
    .innerJoin(members, eq(members.userId, workflows.userId))
    .where(
      and(
        eq(members.organizationId, organizationId),
        sql`not exists (select 1 from ${managementWorkflowScopes} where ${managementWorkflowScopes.workflowId} = ${workflows.id})`
      )
    );
  return [...new Set([...scoped, ...owned].map((row) => row.id))];
}

export async function getCompanyUsage(
  organizationId: string
): Promise<CompanyUsage> {
  try {
    const ids = await workflowIdsFor(organizationId);
    if (ids.length === 0) {
      const [onlyMembers] = await db
        .select({ value: count() })
        .from(members)
        .where(eq(members.organizationId, organizationId));
      const [onlyInvites] = await db
        .select({ value: count() })
        .from(invitations)
        .where(
          and(
            eq(invitations.organizationId, organizationId),
            eq(invitations.status, "pending")
          )
        );
      return {
        activeWorkflows: 0,
        users: (onlyMembers?.value ?? 0) + (onlyInvites?.value ?? 0),
        executionsThisMonth: 0,
      };
    }
    const [activeRow] = await db
      .select({ value: count() })
      .from(workflows)
      .where(and(eq(workflows.active, true), inArray(workflows.id, ids)));
    const [membersRow] = await db
      .select({ value: count() })
      .from(members)
      .where(eq(members.organizationId, organizationId));
    const [invitesRow] = await db
      .select({ value: count() })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, organizationId),
          eq(invitations.status, "pending")
        )
      );
    const [runsRow] = await db
      .select({ value: count() })
      .from(workflowExecutions)
      .where(
        and(
          inArray(workflowExecutions.workflowId, ids),
          gte(workflowExecutions.startedAt, monthStart())
        )
      );
    return {
      activeWorkflows: activeRow?.value ?? 0,
      users: (membersRow?.value ?? 0) + (invitesRow?.value ?? 0),
      executionsThisMonth: runsRow?.value ?? 0,
    };
  } catch {
    return { activeWorkflows: 0, users: 0, executionsThisMonth: 0 };
  }
}

export async function getEntitlements(
  organizationId: string
): Promise<Entitlements> {
  const subscription = await getCompanyBilling(organizationId);
  const usage = await getCompanyUsage(organizationId);
  const planCode = subscription?.planCode || DEFAULT_PLAN_CODE;
  const plan = await findPlan(planCode);
  const limits =
    (subscription?.limitsOverride as PlanLimits | null) || plan?.limits || null;
  const status = subscription?.status || "free";
  return {
    organizationId,
    planCode,
    status,
    interval: subscription?.interval || "month",
    source: subscription?.source || "none",
    limits,
    usage,
    enforced: true,
    blocked: status === "canceled" || status === "paused",
    periodEnd: subscription?.currentPeriodEnd ?? null,
  };
}

function allowanceInput(ent: Entitlements, used: number) {
  return {
    limits: ent.limits,
    enforced: ent.enforced,
    status: ent.status,
    used,
    periodEnd: ent.periodEnd,
  };
}

export async function organizationForWorkflow(
  workflowId: string
): Promise<string | null> {
  try {
    const [scope] = await db
      .select({ organizationId: managementWorkflowScopes.organizationId })
      .from(managementWorkflowScopes)
      .where(eq(managementWorkflowScopes.workflowId, workflowId));
    if (scope) {
      return scope.organizationId;
    }
    // Sin empresa asignada: cuenta contra la empresa de su dueño (la más
    // antigua, para que el resultado sea siempre el mismo).
    const [owner] = await db
      .select({ organizationId: members.organizationId })
      .from(workflows)
      .innerJoin(members, eq(members.userId, workflows.userId))
      .where(eq(workflows.id, workflowId))
      .orderBy(members.createdAt)
      .limit(1);
    return owner?.organizationId ?? null;
  } catch {
    return null;
  }
}

export async function canRunWorkflow(workflowId: string): Promise<Allowance> {
  const organizationId = await organizationForWorkflow(workflowId);
  if (!organizationId) {
    return { ok: true };
  }
  const ent = await getEntitlements(organizationId);
  return decideRun(allowanceInput(ent, ent.usage.executionsThisMonth));
}

export async function canActivateWorkflow(
  workflowId: string
): Promise<Allowance> {
  const organizationId = await organizationForWorkflow(workflowId);
  if (!organizationId) {
    return { ok: true };
  }
  const ent = await getEntitlements(organizationId);
  return decideActivation(allowanceInput(ent, ent.usage.activeWorkflows));
}

export async function canAddUser(organizationId: string): Promise<Allowance> {
  const ent = await getEntitlements(organizationId);
  return decideUser(allowanceInput(ent, ent.usage.users));
}

export type SlotResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/**
 * Reserva un lugar de corrida y ejecuta `work` en la misma transacción, con un
 * lock por empresa: dos pedidos simultáneos en el límite no pasan los dos.
 */
export async function withRunSlot<T>(
  workflowId: string,
  work: (tx: typeof db) => Promise<T>
): Promise<SlotResult<T>> {
  const organizationId = await organizationForWorkflow(workflowId);
  return db.transaction(async (tx) => {
    if (organizationId) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`billing-run:${organizationId}`}))`
      );
      const ent = await getEntitlements(organizationId);
      const decision = decideRun(
        allowanceInput(ent, ent.usage.executionsThisMonth)
      );
      if (!decision.ok) {
        return { ok: false as const, error: decision.error };
      }
    }
    return { ok: true as const, value: await work(tx as unknown as typeof db) };
  });
}

/** Lo mismo para activar un workflow. */
export async function withActivationSlot<T>(
  workflowId: string,
  work: (tx: typeof db) => Promise<T>
): Promise<SlotResult<T>> {
  const organizationId = await organizationForWorkflow(workflowId);
  return db.transaction(async (tx) => {
    if (organizationId) {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`billing-activate:${organizationId}`}))`
      );
      const ent = await getEntitlements(organizationId);
      const decision = decideActivation(
        allowanceInput(ent, ent.usage.activeWorkflows)
      );
      if (!decision.ok) {
        return { ok: false as const, error: decision.error };
      }
    }
    return { ok: true as const, value: await work(tx as unknown as typeof db) };
  });
}
