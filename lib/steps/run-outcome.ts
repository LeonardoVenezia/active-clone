/**
 * Cierre de una corrida: guarda el resultado, resume qué paso falló y avisa
 * por mail al dueño de la empresa (una vez por racha de fallas, no una por
 * corrida).
 *
 * Corre como paso del motor (`"use step"`), así que puede tocar la base y
 * mandar el mail sin bloquear la corrida.
 */
import "server-only";

import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  members,
  projects,
  users,
  workflowExecutionLogs,
  workflowExecutions,
  workflows,
} from "@/lib/db/schema";
import { sendRunFailureEmail } from "@/lib/email";
import {
  consecutiveFailures,
  FAILURE_NOTICE_WINDOW_MINUTES,
  failureNoticeContent,
  shouldSendFailureNotice,
} from "@/lib/reliability/failure-notice";
import type { RunFailureSummary } from "@/lib/reliability/types";
import { redactSensitiveData } from "@/lib/utils/redact";

const RE_1 = /\/$/;

export type RecordRunOutcomeInput = {
  executionId: string;
  status: "success" | "error";
  output?: unknown;
  error?: string;
  startTime: number;
  /** Nodo por el que arrancó la corrida (reintentos desde un paso). */
  resumedFromNodeId?: string;
  /** Versión publicada que corrió (null si corrió el borrador). */
  workflowVersionId?: string;
  workflowVersion?: number;
};

export type RecordRunOutcomeResult = {
  notified: boolean;
  noticeSkipped?: string;
};

async function failureSummaryFor(
  executionId: string,
  fallbackError?: string
): Promise<RunFailureSummary | undefined> {
  const [log] = await db
    .select()
    .from(workflowExecutionLogs)
    .where(
      and(
        eq(workflowExecutionLogs.executionId, executionId),
        eq(workflowExecutionLogs.status, "error")
      )
    )
    .orderBy(workflowExecutionLogs.startedAt)
    .limit(1);

  if (log) {
    const detail = log.failure;
    return {
      logId: log.id,
      nodeId: log.nodeId,
      nodeName: log.nodeName,
      ...(detail?.actionType ? { actionType: detail.actionType } : {}),
      attempts: log.attempts,
      business: detail?.business ?? {
        title: `"${log.nodeName}" no se pudo completar`,
        detail: "El paso falló y no dejó detalle del proveedor.",
        hint: "Mirá el error técnico del paso y reintentá desde ahí.",
      },
    };
  }

  if (!fallbackError) {
    return;
  }
  return {
    nodeId: "",
    nodeName: "La corrida",
    business: {
      title: "La corrida no llegó a completarse",
      detail: fallbackError,
      hint: "Revisá el flujo y volvé a ejecutarlo.",
    },
  };
}

/** A quién se le avisa: dueños y admins de la empresa del flujo; si no hay empresa, el dueño del flujo. */
async function noticeRecipients(workflowId: string): Promise<string[]> {
  const [workflow] = await db
    .select({
      userId: workflows.userId,
      projectId: workflows.projectId,
      ownerEmail: users.email,
    })
    .from(workflows)
    .innerJoin(users, eq(users.id, workflows.userId))
    .where(eq(workflows.id, workflowId))
    .limit(1);

  if (!workflow) {
    return [];
  }

  if (workflow.projectId) {
    const [project] = await db
      .select({ organizationId: projects.organizationId })
      .from(projects)
      .where(eq(projects.id, workflow.projectId))
      .limit(1);
    if (project) {
      const owners = await db
        .select({ email: users.email, role: members.role })
        .from(members)
        .innerJoin(users, eq(users.id, members.userId))
        .where(eq(members.organizationId, project.organizationId));
      const emails = owners
        .filter((row) => row.role === "owner" || row.role === "admin")
        .map((row) => row.email)
        .filter((email): email is string => Boolean(email));
      if (emails.length > 0) {
        return [...new Set(emails)];
      }
    }
  }

  return workflow.ownerEmail ? [workflow.ownerEmail] : [];
}

export async function recordRunOutcomeStep(
  input: RecordRunOutcomeInput
): Promise<RecordRunOutcomeResult> {
  "use step";

  const { executionId, status, output, error, startTime } = input;
  const duration = Date.now() - startTime;

  const [execution] = await db
    .select({
      id: workflowExecutions.id,
      workflowId: workflowExecutions.workflowId,
    })
    .from(workflowExecutions)
    .where(eq(workflowExecutions.id, executionId))
    .limit(1);

  if (!execution) {
    return { notified: false, noticeSkipped: "La corrida ya no existe." };
  }

  const failure =
    status === "error"
      ? await failureSummaryFor(executionId, error)
      : undefined;

  const aviso =
    status === "error" && failure
      ? await avisarFallaDeCorrida({
          executionId,
          workflowId: execution.workflowId,
          failure,
        })
      : { notified: false, noticeSkipped: undefined };
  const { notified, noticeSkipped } = aviso;

  await db
    .update(workflowExecutions)
    .set({
      status,
      output: redactSensitiveData(output),
      error,
      ...(failure
        ? {
            failure: {
              ...failure,
              notified,
              ...(noticeSkipped ? { noticeSkipped } : {}),
            },
          }
        : {}),
      ...(notified ? { notifiedAt: new Date() } : {}),
      ...(input.workflowVersionId
        ? { workflowVersionId: input.workflowVersionId }
        : {}),
      ...(input.workflowVersion === undefined
        ? {}
        : { workflowVersion: input.workflowVersion }),
      completedAt: new Date(),
      duration: duration.toString(),
    })
    .where(eq(workflowExecutions.id, executionId));

  return { notified, ...(noticeSkipped ? { noticeSkipped } : {}) };
}

/** Avisa al dueño cuando una corrida falla, una vez por racha. */
async function avisarFallaDeCorrida(params: {
  executionId: string;
  workflowId: string;
  failure: RunFailureSummary;
}): Promise<{ notified: boolean; noticeSkipped?: string }> {
  const { executionId, workflowId, failure } = params;

  // Racha: cuántas corridas seguidas fallaron (incluida ésta).
  const recent = await db
    .select({ status: workflowExecutions.status })
    .from(workflowExecutions)
    .where(eq(workflowExecutions.workflowId, workflowId))
    .orderBy(desc(workflowExecutions.startedAt))
    .limit(20);
  failure.streak = Math.max(1, consecutiveFailures(recent));

  // Un aviso por racha: si hubo un éxito después del último aviso, la racha
  // es nueva y corresponde avisar.
  const [lastNotice] = await db
    .select({ notifiedAt: workflowExecutions.notifiedAt })
    .from(workflowExecutions)
    .where(
      and(
        eq(workflowExecutions.workflowId, workflowId),
        isNotNull(workflowExecutions.notifiedAt)
      )
    )
    .orderBy(desc(workflowExecutions.notifiedAt))
    .limit(1);
  const [lastSuccess] = await db
    .select({ startedAt: workflowExecutions.startedAt })
    .from(workflowExecutions)
    .where(
      and(
        eq(workflowExecutions.workflowId, workflowId),
        eq(workflowExecutions.status, "success")
      )
    )
    .orderBy(desc(workflowExecutions.startedAt))
    .limit(1);

  const lastNoticeAt = lastNotice?.notifiedAt ?? null;
  const streakIsNew =
    !lastNoticeAt ||
    (lastSuccess?.startedAt ? lastSuccess.startedAt > lastNoticeAt : false);

  const now = new Date();
  const decision = shouldSendFailureNotice({
    lastNotifiedAt: streakIsNew ? null : lastNoticeAt,
    now,
    windowMinutes: FAILURE_NOTICE_WINDOW_MINUTES,
  });
  if (!decision.send) {
    return {
      notified: false,
      noticeSkipped: "Ya se avisó por esta racha hace poco.",
    };
  }

  const recipients = await noticeRecipients(workflowId);
  if (recipients.length === 0) {
    return {
      notified: false,
      noticeSkipped: "El flujo no tiene un dueño con mail.",
    };
  }

  const [workflow] = await db
    .select({ name: workflows.name })
    .from(workflows)
    .where(eq(workflows.id, workflowId))
    .limit(1);
  const content = failureNoticeContent({
    workflowName: workflow?.name ?? "Flujo",
    stepName: failure.nodeName,
    business: failure.business,
    when: now,
    streak: failure.streak,
    runUrl: runUrl(executionId),
  });
  try {
    await sendRunFailureEmail({
      to: recipients,
      subject: content.subject,
      text: content.text,
    });
    return { notified: true };
  } catch (sendError) {
    console.error("[run-outcome] Failure notice not sent:", sendError);
    return {
      notified: false,
      noticeSkipped:
        sendError instanceof Error
          ? `No se pudo mandar el aviso: ${sendError.message}`
          : "No se pudo mandar el aviso.",
    };
  }
}

/** Link a la corrida dentro de la app (relativo: el mail no inventa dominios). */
function runUrl(executionId: string): string | undefined {
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL;
  if (!base) {
    return;
  }
  return `${base.replace(RE_1, "")}/history?run=${executionId}`;
}
