/**
 * Server-only workflow logging functions
 * These replace the HTTP endpoint for better security
 */
import "server-only";
import type { RunFailureSummary, StepFailureDetail } from "./reliability/types";
import type { TemplateDiagnostic } from "./template-diagnostics";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { workflowExecutionLogs, workflowExecutions } from "@/lib/db/schema";

export type LogStepStartParams = {
  executionId: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  input?: unknown;
  warnings?: TemplateDiagnostic[];
};

export type LogStepStartResult = {
  logId: string;
  startTime: number;
};

/**
 * Log the start of a step execution
 */
export async function logStepStartDb(
  params: LogStepStartParams
): Promise<LogStepStartResult> {
  const [log] = await db
    .insert(workflowExecutionLogs)
    .values({
      executionId: params.executionId,
      nodeId: params.nodeId,
      nodeName: params.nodeName,
      nodeType: params.nodeType,
      status: "running",
      input: params.input,
      warnings: params.warnings?.length ? params.warnings : undefined,
      attempts: 1,
      startedAt: new Date(),
    })
    .returning();

  return {
    logId: log.id,
    startTime: Date.now(),
  };
}

/**
 * Marca cuántos intentos lleva el paso. Se escribe mientras corre, así una
 * corrida que se corta en medio de un reintento no queda diciendo "1 intento".
 */
export async function logStepAttemptDb(params: {
  logId: string;
  attempts: number;
}): Promise<void> {
  if (!params.logId) {
    return;
  }
  await db
    .update(workflowExecutionLogs)
    .set({ attempts: params.attempts })
    .where(eq(workflowExecutionLogs.id, params.logId));
}

export type LogStepCompleteParams = {
  logId: string;
  startTime: number;
  status: "success" | "error";
  output?: unknown;
  error?: string;
  attempts?: number;
  failure?: StepFailureDetail;
};

/**
 * Log the completion of a step execution
 */
export async function logStepCompleteDb(
  params: LogStepCompleteParams
): Promise<void> {
  const duration = Date.now() - params.startTime;

  await db
    .update(workflowExecutionLogs)
    .set({
      status: params.status,
      output: params.output,
      error: params.error,
      ...(params.attempts === undefined ? {} : { attempts: params.attempts }),
      ...(params.failure ? { failure: params.failure } : {}),
      completedAt: new Date(),
      duration: duration.toString(),
    })
    .where(eq(workflowExecutionLogs.id, params.logId));
}

export type LogWorkflowCompleteParams = {
  executionId: string;
  status: "success" | "error";
  output?: unknown;
  error?: string;
  startTime: number;
  failure?: RunFailureSummary;
};

/**
 * Log the completion of a workflow execution
 */
export async function logWorkflowCompleteDb(
  params: LogWorkflowCompleteParams
): Promise<void> {
  const duration = Date.now() - params.startTime;

  await db
    .update(workflowExecutions)
    .set({
      status: params.status,
      output: params.output,
      error: params.error,
      ...(params.failure ? { failure: params.failure } : {}),
      completedAt: new Date(),
      duration: duration.toString(),
    })
    .where(eq(workflowExecutions.id, params.executionId));
}
