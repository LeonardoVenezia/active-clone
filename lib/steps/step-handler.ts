/**
 * Step Handler - Logging utilities for workflow builder UI
 * These functions are called FROM INSIDE steps (within "use step" context)
 * Uses direct database calls for security (no HTTP endpoint)
 */
import "server-only";
import { buildStepFailure } from "../reliability/failure-detail";
import {
  decideRetry,
  type RetryDecision,
  type RetrySettings,
  retrySettingsFromConfig,
} from "../reliability/retry-policy";
import {
  motivoSinReintento,
  retrySettingsParaPaso,
} from "../reliability/side-effects";
import type {
  StepFailureBusiness,
  StepFailureDetail,
} from "../reliability/types";
import type { TemplateDiagnostic } from "../template-diagnostics";
import { redactSensitiveData } from "../utils/redact";
import {
  logStepAttemptDb,
  logStepCompleteDb,
  logStepStartDb,
  logWorkflowCompleteDb,
} from "../workflow-logging";
import { credentialValuesFor, scrubCredentialValues } from "./credential-scrub";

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
async function logStepComplete(params: {
  logInfo: LogInfo;
  status: "success" | "error";
  output?: unknown;
  error?: string;
  extra?: { attempts?: number; failure?: StepFailureDetail };
}): Promise<void> {
  const { logInfo, status, output, error, extra } = params;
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
/** Deja registrado el intento fallido, espera lo que pide la política y sigue. */
async function prepararReintento(params: {
  decision: RetryDecision;
  attempts: number;
  logInfo: LogInfo;
  context: StepContextWithWorkflow | undefined;
  errorMessage: string;
}): Promise<void> {
  const { decision, attempts, logInfo, context, errorMessage } = params;
  console.log("[stepHandler] Retrying step", {
    nodeId: context?.nodeId,
    attempt: attempts + 1,
    delayMs: decision.delayMs,
    error: errorMessage,
  });
  if (logInfo.logId) {
    await logStepAttemptDb({ logId: logInfo.logId, attempts }).catch((error) =>
      console.error("[stepHandler] Failed to log attempt:", error)
    );
  }
  await sleep(decision.delayMs);
}

/** Si se agotaron los intentos, el aviso al usuario lo dice. */
function conAvisoDeIntentos(
  business: StepFailureBusiness,
  decision: RetryDecision,
  maxAttempts: number
): StepFailureBusiness {
  if (decision.reason !== "exhausted") {
    return business;
  }
  return {
    ...business,
    hint: `${business.hint} Se agotaron los ${maxAttempts} intentos automáticos de este paso.`,
  };
}

/** Cierra la corrida en el log si el paso trae el pedido de cierre del workflow. */
async function avisarFinDeWorkflow(
  context: StepContextWithWorkflow | undefined
): Promise<void> {
  if (!(context?._workflowComplete && context.executionId)) {
    return;
  }
  await logWorkflowComplete({
    executionId: context.executionId,
    ...context._workflowComplete,
  });
}

/** Un intento del paso: éxito, o falla con su mensaje y el resultado crudo. */
async function correrUnaVez<TOutput>(
  stepLogic: () => Promise<TOutput>
): Promise<AttemptOutcome<TOutput>> {
  try {
    const result = await stepLogic();
    const estandar = resultadoEstandar(result);
    if (estandar === undefined && esFalloEstandar(result)) {
      return {
        ok: false,
        errorMessage: mensajeDeFalloEstandar(result),
        result,
      };
    }
    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
      error,
    };
  }
}

/** `{ success: false, error }`: el paso avisó que falló sin lanzar excepción. */
function esFalloEstandar(result: unknown): boolean {
  if (!result || typeof result !== "object" || !("success" in result)) {
    return false;
  }
  return (result as { success: unknown }).success === false;
}

function mensajeDeFalloEstandar(result: unknown): string {
  const errorResult = result as { error?: string | { message: string } };
  return typeof errorResult.error === "string"
    ? errorResult.error
    : errorResult.error?.message || "Step execution failed";
}

/** Los pasos pueden devolver `{ success, data }`; el resto, el valor directo. */
function resultadoEstandar(
  result: unknown
): { success: true; data?: unknown } | undefined {
  const esEstandar =
    result &&
    typeof result === "object" &&
    "success" in result &&
    typeof (result as { success: unknown }).success === "boolean";
  if (!esEstandar) {
    return;
  }
  const estandar = result as { success: boolean; data?: unknown };
  return estandar.success ? { success: true, data: estandar.data } : undefined;
}

/** Mensaje del error, venga como excepción, texto o respuesta con `message`. */
function mensajeDeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return (error as { message?: string })?.message || "Step execution failed";
}

/** El error del intento, en lenguaje de negocio, para guardarlo en el log. */
function describirFallaDePaso(params: {
  error: unknown;
  attempts: number;
  context: StepContextWithWorkflow | undefined;
  input: Record<string, unknown>;
}): { errorMessage: string; failure: StepFailureDetail } {
  const errorMessage = mensajeDeError(params.error);
  const failure = buildStepFailure({
    actionType: params.context?.nodeType,
    actionLabel: params.context?.nodeName,
    error: errorMessage,
    stepInput: params.input,
    attempts: params.attempts,
  });
  return { errorMessage, failure };
}

/**
 * El texto que explica la falla: si el paso tiene efecto, dice que no se
 * reintenta y que se revise si el primero llegó; si no, el aviso de intentos
 * de siempre.
 */
function conMotivoDelPaso(params: {
  failure: StepFailureDetail;
  accion?: string;
  config?: Record<string, unknown>;
  decision: RetryDecision;
  maxAttempts: number;
}): StepFailureBusiness {
  // Va la config del paso: sin ella, un HTTP Request POST se leería como GET
  // y el aviso no diría que no se reintenta.
  const motivo = motivoSinReintento(params.accion, params.config);
  if (motivo) {
    return { ...params.failure.business, hint: motivo };
  }
  return conAvisoDeIntentos(
    params.failure.business,
    params.decision,
    params.maxAttempts
  );
}

/**
 * Reintento que le corresponde a este paso. Un paso que cobra, factura o manda
 * algo no se reintenta solo: si el primero llegó y la respuesta se perdió, el
 * reintento lo duplica.
 */
function reintentoDelPaso(
  input: StepInput,
  context: StepContextWithWorkflow | undefined
): { accion?: string; retrySettings: RetrySettings } {
  const config = input as unknown as Record<string, unknown>;
  const accion = context?.nodeType;
  return {
    accion,
    retrySettings: retrySettingsParaPaso(
      retrySettingsFromConfig(config),
      accion,
      config
    ),
  };
}

export async function withStepLogging<TInput extends StepInput, TOutput>(
  input: TInput,
  stepLogic: () => Promise<TOutput>,
  options?: { preserveErrorData?: boolean }
): Promise<TOutput> {
  // Extract context and log input without internal fields
  const context = input._context as StepContextWithWorkflow | undefined;
  const loggedInput = stripInternalFields(input);
  const logInfo = await logStepStart(context, loggedInput);
  const { accion, retrySettings } = reintentoDelPaso(input, context);
  // Secretos de la conexión de este paso, para taparlos aunque viajen en un texto.
  const credentialValues = credentialValuesFor(
    (input as { integrationId?: string }).integrationId
  );

  const describe = (error: unknown, intentos: number) => {
    const described = describirFallaDePaso({
      error,
      attempts: intentos,
      context,
      input: input as unknown as Record<string, unknown>,
    });
    return {
      ...described,
      errorMessage: scrubCredentialValues(
        described.errorMessage,
        credentialValues
      ),
    };
  };

  let attempts = 0;

  const runOnce = () => correrUnaVez(stepLogic);

  const finishError = async (
    errorMessage: string,
    failure: StepFailureDetail,
    rawResult?: unknown,
    preserveData?: unknown
  ) => {
    const cleanError = scrubCredentialValues(errorMessage, credentialValues);
    const loggedOutput = options?.preserveErrorData
      ? { data: preserveData, error: cleanError }
      : (rawResult ?? { message: cleanError });
    await logStepComplete({
      logInfo,
      status: "error",
      output: scrubCredentialValues(loggedOutput, credentialValues),
      error: cleanError,
      extra: { attempts, failure },
    });
    // If this step should also log workflow completion, do it now
    await avisarFinDeWorkflow(context);
  };

  for (;;) {
    attempts += 1;
    const outcome = await runOnce();

    if (outcome.ok) {
      const result = outcome.result;
      const successResult = resultadoEstandar(result);
      const loggedOutput = successResult
        ? (successResult.data ?? result)
        : result;
      await logStepComplete({
        logInfo,
        status: "success",
        output: scrubCredentialValues(loggedOutput, credentialValues),
        extra: { attempts },
      });
      await avisarFinDeWorkflow(context);
      return result;
    }

    const decision = decideRetry({
      settings: retrySettings,
      attemptsDone: attempts,
      errorText: outcome.errorMessage,
    });

    if (decision.retry) {
      await prepararReintento({
        decision,
        attempts,
        logInfo,
        context,
        errorMessage: outcome.errorMessage,
      });
      continue;
    }

    const { failure } = describe(outcome.errorMessage, attempts);
    failure.business = conMotivoDelPaso({
      failure,
      accion,
      config: input as unknown as Record<string, unknown>,
      decision,
      maxAttempts: retrySettings.maxAttempts,
    });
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
