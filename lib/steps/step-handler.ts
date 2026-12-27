/**
 * Step Handler - Logging utilities for workflow builder UI
 * These functions are called FROM INSIDE steps (within "use step" context)
 * Uses direct database calls for security (no HTTP endpoint)
 */
import "server-only";
import { buildStepFailure } from "../reliability/failure-detail";
import {
  decideRetry,
  retrySettingsFromConfig,
} from "../reliability/retry-policy";
import type { StepFailureDetail } from "../reliability/types";
import type { TemplateDiagnostic } from "../template-diagnostics";

import { redactSensitiveData } from "../utils/redact";
import {
  logStepAttemptDb,
  logStepCompleteDb,
  logStepStartDb,
  logWorkflowCompleteDb,
} from "../workflow-logging";

export type StepContext = {
  workflowId?: string;
  executionId?: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  warnings?: TemplateDiagnostic[];
};

/**
 * Base input type that all steps should extend
 * Adds optional _context for logging
 */
export type StepInput = {
  _context?: StepContext;
};

type LogInfo = {
  logId: string;
  startTime: number;
};

/**
 * Log the start of a step execution
 */
async function logStepStart(
  context: StepContext | undefined,
  input: unknown
): Promise<LogInfo> {
  if (!context?.executionId) {
    return { logId: "", startTime: Date.now() };
  }

  try {
    const redactedInput = redactSensitiveData(input);

    const result = await logStepStartDb({
      executionId: context.executionId,
      nodeId: context.nodeId,
      nodeName: context.nodeName,
      nodeType: context.nodeType,
      input: redactedInput,
      warnings: context.warnings,
    });

    return result;
  } catch (error) {
    console.error("[stepHandler] Failed to log start:", error);
    return { logId: "", startTime: Date.now() };
  }
}

/**
 * Log the completion of a step execution
 */
async function logStepComplete(
  logInfo: LogInfo,
  status: "success" | "error",
  output?: unknown,
  error?: string,
  extra?: { attempts?: number; failure?: StepFailureDetail }
): Promise<void> {
  if (!logInfo.logId) {
    return;
  }

  try {
    const redactedOutput = redactSensitiveData(output);

    await logStepCompleteDb({
      logId: logInfo.logId,
      startTime: logInfo.startTime,
      status,
      output: redactedOutput,
      error,
      ...(extra?.attempts === undefined ? {} : { attempts: extra.attempts }),
      ...(extra?.failure ? { failure: extra.failure } : {}),
    });
  } catch (err) {
    console.error("[stepHandler] Failed to log completion:", err);
  }
}

/**
 * Internal fields to strip from logged input
 */
const INTERNAL_FIELDS = [
  "_context",
  "actionType",
  "integrationId",
  "retryEnabled",
  "retryMaxAttempts",
  "retryDelaySeconds",
  "retryBackoff",
] as const;

/**
 * Strip internal fields from input for logging (we don't want to log internal metadata)
 */
function stripInternalFields<T extends StepInput>(
  input: T
): Omit<T, "_context" | "actionType" | "integrationId"> {
  const result = { ...input };
  for (const field of INTERNAL_FIELDS) {
    delete (result as Record<string, unknown>)[field];
  }
  return result as Omit<T, "_context" | "actionType" | "integrationId">;
}

/**
 * Log workflow execution completion
 * Call this from within a step context to update the overall workflow status
 */
export async function logWorkflowComplete(options: {
  executionId: string;
  status: "success" | "error";
  output?: unknown;
  error?: string;
  startTime: number;
}): Promise<void> {
  try {
    const redactedOutput = redactSensitiveData(options.output);

    await logWorkflowCompleteDb({
      executionId: options.executionId,
      status: options.status,
      output: redactedOutput,
      error: options.error,
      startTime: options.startTime,
    });
  } catch (err) {
    console.error("[stepHandler] Failed to log workflow completion:", err);
  }
}

/**
 * Extended context that includes workflow completion info
 */
export type StepContextWithWorkflow = StepContext & {
  _workflowComplete?: {
    status: "success" | "error";
    output?: unknown;
    error?: string;
    startTime: number;
  };
};

/**
 * Extended input type for steps that may handle workflow completion
 */
export type StepInputWithWorkflow = {
  _context?: StepContextWithWorkflow;
};

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type AttemptOutcome<TOutput> =
  | { ok: true; result: TOutput }
  | {
      ok: false;
      errorMessage: string;
      /** Resultado estandarizado { success:false } devuelto por el paso, si lo hubo. */
      result?: TOutput;
      /** Error lanzado, si el paso tiró una excepción. */
      error?: unknown;
    };

/**
 * Corre la lógica del paso con reintento automático y deja registrado en el
 * log: cuántos intentos fueron, qué dato falló y el error en lenguaje de
 * negocio. El reintento sólo se activa por nodo (config del paso) y sólo para
 * fallas pasajeras; ver lib/reliability/retry-policy.ts.
 */
export async function withStepLogging<TInput extends StepInput, TOutput>(
  input: TInput,
  stepLogic: () => Promise<TOutput>,
  options?: { preserveErrorData?: boolean }
): Promise<TOutput> {
  // Extract context and log input without internal fields
  const context = input._context as StepContextWithWorkflow | undefined;
  const loggedInput = stripInternalFields(input);
  const logInfo = await logStepStart(context, loggedInput);
  const retrySettings = retrySettingsFromConfig(
    input as unknown as Record<string, unknown>
  );

  const describe = (
    error: unknown,
    attempts: number
  ): { errorMessage: string; failure: StepFailureDetail } => {
    const errorMessage =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : (error as { message?: string })?.message || "Step execution failed";
    const failure = buildStepFailure({
      actionType: context?.nodeType,
      actionLabel: context?.nodeName,
      error: errorMessage,
      stepInput: input as unknown as Record<string, unknown>,
      attempts,
    });
    return { errorMessage, failure };
  };

  let attempts = 0;

  const runOnce = async (): Promise<AttemptOutcome<TOutput>> => {
    try {
      const result = await stepLogic();
      const isStandardized =
        result &&
        typeof result === "object" &&
        "success" in result &&
        typeof (result as { success: unknown }).success === "boolean";
      if (
        isStandardized &&
        (result as { success: boolean }).success === false
      ) {
        const errorResult = result as {
          success: false;
          error?: string | { message: string };
        };
        const errorMessage =
          typeof errorResult.error === "string"
            ? errorResult.error
            : errorResult.error?.message || "Step execution failed";
        return { ok: false, errorMessage, result };
      }
      return { ok: true, result };
    } catch (error) {
      return {
        ok: false,
        errorMessage: error instanceof Error ? error.message : "Unknown error",
        error,
      };
    }
  };

  const finishError = async (
    errorMessage: string,
    failure: StepFailureDetail,
    rawResult?: unknown,
    preserveData?: unknown
  ) => {
    const loggedOutput = options?.preserveErrorData
      ? { data: preserveData, error: errorMessage }
      : (rawResult ?? { message: errorMessage });
    await logStepComplete(logInfo, "error", loggedOutput, errorMessage, {
      attempts,
      failure,
    });
    // If this step should also log workflow completion, do it now
    if (context?._workflowComplete && context.executionId) {
      await logWorkflowComplete({
        executionId: context.executionId,
        ...context._workflowComplete,
      });
    }
  };

  for (;;) {
    attempts += 1;
    const outcome = await runOnce();

    if (outcome.ok) {
      const result = outcome.result;
      const isStandardized =
        result &&
        typeof result === "object" &&
        "success" in result &&
        typeof (result as { success: unknown }).success === "boolean";
      const successResult = isStandardized
        ? (result as { success: true; data?: unknown })
        : undefined;
      const loggedOutput = successResult
        ? (successResult.data ?? result)
        : result;
      await logStepComplete(logInfo, "success", loggedOutput, undefined, {
        attempts,
      });
      if (context?._workflowComplete && context.executionId) {
        await logWorkflowComplete({
          executionId: context.executionId,
          ...context._workflowComplete,
        });
      }
      return result;
    }

    const decision = decideRetry({
      settings: retrySettings,
      attemptsDone: attempts,
      errorText: outcome.errorMessage,
    });

    if (decision.retry) {
      console.log("[stepHandler] Retrying step", {
        nodeId: context?.nodeId,
        attempt: attempts + 1,
        delayMs: decision.delayMs,
        error: outcome.errorMessage,
      });
      if (logInfo.logId) {
        await logStepAttemptDb({ logId: logInfo.logId, attempts }).catch(
          (error) =>
            console.error("[stepHandler] Failed to log attempt:", error)
        );
      }
      await sleep(decision.delayMs);
      continue;
    }

    const { failure } = describe(outcome.errorMessage, attempts);
    failure.business = {
      ...failure.business,
      hint:
        decision.reason === "exhausted"
          ? `${failure.business.hint} Se agotaron los ${retrySettings.maxAttempts} intentos automáticos de este paso.`
          : failure.business.hint,
    };
    const rawResult = outcome.result ?? outcome.error;
    await finishError(
      outcome.errorMessage,
      failure,
      rawResult,
      (outcome.result as { data?: unknown } | undefined)?.data
    );
    // Mismo contrato que antes del reintento: si el paso devolvió un resultado
    // de error estandarizado, se devuelve tal cual (el motor lo interpreta);
    // si tiró una excepción, se propaga.
    if (outcome.result !== undefined) {
      return outcome.result;
    }
    throw outcome.error instanceof Error
      ? outcome.error
      : new Error(outcome.errorMessage);
  }
}
