/**
 * Reintento automático por paso: cuándo se reintenta, cuántas veces y cuánto
 * se espera entre intentos.
 *
 * Regla de oro: un reintento nunca puede repetir un efecto que ya se hizo ni
 * insistir con un dato que el servicio ya rechazó. Por eso sólo se reintentan
 * fallas pasajeras (sin conexión, tiempo agotado, límite del servicio, error
 * del proveedor) y nunca un dato inválido, una credencial vencida ni una
 * aprobación rechazada.
 *
 * Por defecto está apagado: activarlo es una decisión por paso, así ningún
 * flujo existente cambia de comportamiento.
 */

export type RetryBackoff = "fixed" | "double";

export type RetrySettings = {
  enabled: boolean;
  /** Intentos totales, contando el primero. */
  maxAttempts: number;
  initialDelayMs: number;
  backoff: RetryBackoff;
  maxDelayMs: number;
};

export const RETRY_MAX_ATTEMPTS_CAP = 5;
export const RETRY_MAX_INITIAL_DELAY_MS = 60_000;
/** Tope de espera acumulada dentro de un mismo paso (suma de todas las esperas). */
export const RETRY_TOTAL_WAIT_CAP_MS = 120_000;

export const RETRY_DEFAULTS: RetrySettings = {
  enabled: false,
  maxAttempts: 3,
  initialDelayMs: 2000,
  backoff: "double",
  maxDelayMs: 60_000,
};

/** Errores que no tienen sentido reintentar: el mismo pedido va a fallar igual. */
const NON_RETRYABLE: RegExp[] = [
  /no reintentar/i,
  /aprobaci[oó]n rechazada/i,
  /\b(400|401|403|404|405|409|410|422)\b/,
  /unauthorized|forbidden|invalid[_ ]?(api[_ ]?key|grant|token|client|scope)/i,
  /credencial|credential/i,
  /not found|no encontrad/i,
  /unknown action type|has no action type|not registered in the plugin/i,
  /is not a list|no es una lista/i,
  /required|obligatori|inv[aá]lid|no es v[aá]lid|mal definid/i,
  /unsupported|not supported|no soportad/i,
  /missing|falta /i,
];

/** Fallas pasajeras: el mismo pedido puede salir bien en el intento siguiente. */
const RETRYABLE: RegExp[] = [
  /\b(408|425|429|500|502|503|504)\b/,
  /timeout|timed out|etimedout|esockettimedout/i,
  /econnreset|econnrefused|enotfound|eai_again|epipe|socket hang up/i,
  /network|fetch failed|networkerror|dns/i,
  /rate limit|too many requests|demasiadas solicitudes/i,
  /temporarily unavailable|service unavailable|internal server error|bad gateway/i,
];

export function isRetryableError(
  errorText: string | undefined | null
): boolean {
  const text = (errorText ?? "").trim();
  if (!text) {
    return false;
  }
  // Lo que nunca se reintenta gana: un "400 ... timeout" sigue siendo un dato inválido.
  if (NON_RETRYABLE.some((pattern) => pattern.test(text))) {
    return false;
  }
  return RETRYABLE.some((pattern) => pattern.test(text));
}

function positiveNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed > 0
    ? parsed
    : fallback;
}

/**
 * Lee la configuración de reintento de un nodo. Acepta segundos (lo que
 * escribe la interfaz) y milisegundos (lo que ya está guardado).
 */
export function retrySettingsFromConfig(
  config?: Record<string, unknown> | null
): RetrySettings {
  const raw = config ?? {};
  const enabled =
    raw.retryEnabled === true ||
    raw.retryEnabled === "true" ||
    (raw.retryEnabled === undefined && raw.retryMaxAttempts !== undefined
      ? positiveNumber(raw.retryMaxAttempts, 1) > 1
      : false);
  const maxAttempts = Math.min(
    Math.round(
      positiveNumber(raw.retryMaxAttempts, RETRY_DEFAULTS.maxAttempts)
    ),
    RETRY_MAX_ATTEMPTS_CAP
  );
  const delaySeconds = positiveNumber(
    raw.retryDelaySeconds,
    RETRY_DEFAULTS.initialDelayMs / 1000
  );
  const initialDelayMs = Math.min(
    Math.round(positiveNumber(raw.retryInitialDelayMs, delaySeconds * 1000)),
    RETRY_MAX_INITIAL_DELAY_MS
  );
  const backoff: RetryBackoff =
    raw.retryBackoff === "fixed" || raw.retryBackoff === "double"
      ? raw.retryBackoff
      : RETRY_DEFAULTS.backoff;
  return {
    enabled,
    maxAttempts: Math.max(1, maxAttempts),
    initialDelayMs,
    backoff,
    maxDelayMs: RETRY_DEFAULTS.maxDelayMs,
  };
}

/** Espera antes del intento número `attempt` (1 = el primero, que no espera). */
export function retryDelayMs(settings: RetrySettings, attempt: number): number {
  if (attempt <= 1) {
    return 0;
  }
  const step = attempt - 2;
  const raw =
    settings.backoff === "double"
      ? settings.initialDelayMs * 2 ** step
      : settings.initialDelayMs;
  return Math.min(Math.round(raw), settings.maxDelayMs);
}

/** Suma de esperas ya hechas después de `failedAttempts` intentos fallidos. */
export function totalWaitMs(
  settings: RetrySettings,
  failedAttempts: number
): number {
  let total = 0;
  for (let attempt = 2; attempt <= failedAttempts + 1; attempt++) {
    total += retryDelayMs(settings, attempt);
  }
  return total;
}

export type RetryDecision = {
  retry: boolean;
  delayMs: number;
  reason?: "disabled" | "exhausted" | "not-retryable" | "wait-cap" | "retry";
};

/** Decide si corresponde otro intento después de `attemptsDone` intentos. */
export function decideRetry(params: {
  settings: RetrySettings;
  attemptsDone: number;
  errorText?: string | null;
}): RetryDecision {
  const { settings, attemptsDone, errorText } = params;
  if (!settings.enabled) {
    return { retry: false, delayMs: 0, reason: "disabled" };
  }
  if (attemptsDone >= settings.maxAttempts) {
    return { retry: false, delayMs: 0, reason: "exhausted" };
  }
  if (!isRetryableError(errorText)) {
    return { retry: false, delayMs: 0, reason: "not-retryable" };
  }
  const delayMs = retryDelayMs(settings, attemptsDone + 1);
  if (totalWaitMs(settings, attemptsDone) + delayMs > RETRY_TOTAL_WAIT_CAP_MS) {
    return { retry: false, delayMs: 0, reason: "wait-cap" };
  }
  return { retry: true, delayMs, reason: "retry" };
}
