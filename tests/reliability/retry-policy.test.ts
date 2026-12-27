import assert from "node:assert/strict";
import test from "node:test";

import {
  decideRetry,
  isRetryableError,
  RETRY_MAX_ATTEMPTS_CAP,
  retryDelayMs,
  retrySettingsFromConfig,
  sanitizeErrorText,
  totalWaitMs,
} from "../../lib/reliability/retry-policy";

test("por defecto el reintento está apagado y no cambia nada", () => {
  const settings = retrySettingsFromConfig({});
  assert.equal(settings.enabled, false);
  assert.equal(settings.maxAttempts, 3);
  const decision = decideRetry({
    settings,
    attemptsDone: 1,
    errorText: "HTTP request failed with status 503: unavailable",
  });
  assert.equal(decision.retry, false);
  assert.equal(decision.reason, "disabled");
});

test("se activa por nodo y respeta el tope de intentos", () => {
  const settings = retrySettingsFromConfig({
    retryEnabled: true,
    retryMaxAttempts: 99,
    retryDelaySeconds: 1,
  });
  assert.equal(settings.enabled, true);
  assert.equal(settings.maxAttempts, RETRY_MAX_ATTEMPTS_CAP);

  assert.equal(
    decideRetry({
      settings,
      attemptsDone: 1,
      errorText: "fetch failed",
    }).retry,
    true
  );
  const exhausted = decideRetry({
    settings,
    attemptsDone: RETRY_MAX_ATTEMPTS_CAP,
    errorText: "fetch failed",
  });
  assert.equal(exhausted.retry, false);
  assert.equal(exhausted.reason, "exhausted");
});

test("la espera crece con cada intento y tiene tope", () => {
  const settings = retrySettingsFromConfig({
    retryEnabled: true,
    retryMaxAttempts: 5,
    retryDelaySeconds: 2,
  });
  assert.equal(retryDelayMs(settings, 1), 0);
  assert.equal(retryDelayMs(settings, 2), 2000);
  assert.equal(retryDelayMs(settings, 3), 4000);
  assert.equal(retryDelayMs(settings, 4), 8000);
  assert.equal(totalWaitMs(settings, 3), 14_000);
});

test("la espera fija no se duplica", () => {
  const settings = retrySettingsFromConfig({
    retryEnabled: true,
    retryDelaySeconds: 5,
    retryBackoff: "fixed",
  });
  assert.equal(retryDelayMs(settings, 2), 5000);
  assert.equal(retryDelayMs(settings, 3), 5000);
});

test("no se reintenta un dato inválido ni una credencial vencida", () => {
  assert.equal(
    isRetryableError("HTTP request failed with status 400: invalid email"),
    false
  );
  assert.equal(
    isRetryableError("HTTP request failed with status 401: unauthorized"),
    false
  );
  assert.equal(
    isRetryableError("La conexión no autoriza: credencial vencida"),
    false
  );
  assert.equal(isRetryableError("Aprobación rechazada."), false);
  assert.equal(
    isRetryableError(
      "No se pudo confirmar el resultado remoto. No reintentar automáticamente."
    ),
    false
  );
  // Un 400 con la palabra timeout sigue siendo un dato inválido.
  assert.equal(
    isRetryableError(
      "HTTP request failed with status 400: timeout field invalid"
    ),
    false
  );
});

test("sí se reintenta una falla pasajera", () => {
  assert.equal(
    isRetryableError("HTTP request failed with status 503: unavailable"),
    true
  );
  assert.equal(
    isRetryableError("HTTP request failed with status 429: too many requests"),
    true
  );
  assert.equal(isRetryableError("fetch failed: ETIMEDOUT"), true);
  assert.equal(isRetryableError("socket hang up"), true);
  assert.equal(isRetryableError(""), false);
  assert.equal(isRetryableError("algo raro pasó"), false);
});

test("el tope de espera acumulada corta la cadena de reintentos", () => {
  const settings = retrySettingsFromConfig({
    retryEnabled: true,
    retryMaxAttempts: 5,
    retryDelaySeconds: 60,
  });
  const decision = decideRetry({
    settings,
    attemptsDone: 3,
    errorText: "HTTP request failed with status 503",
  });
  assert.equal(decision.retry, false);
  assert.equal(decision.reason, "wait-cap");
});

test("un dominio con 'invalid' en el nombre no convierte una falla de red en dato inválido", () => {
  // Caso real de la verificación en producción: https://falla.invalid/api
  const real =
    "HTTP request failed: fetch failed: getaddrinfo ENOTFOUND falla.invalid";
  assert.equal(isRetryableError(real), true);
  assert.equal(
    decideRetry({
      settings: retrySettingsFromConfig({ retryEnabled: true }),
      attemptsDone: 1,
      errorText: real,
    }).retry,
    true
  );
});

test("un 4xx sigue sin reintentarse aunque la URL traiga números o palabras raras", () => {
  assert.equal(
    isRetryableError(
      "HTTP request failed with status 400: https://api.falla.invalid/500 timeout"
    ),
    false
  );
  assert.equal(
    isRetryableError(
      "HTTP request failed with status 404: /api/falla.invalid/503"
    ),
    false
  );
});

test("sanitizeErrorText deja el mensaje sin URLs ni dominios", () => {
  const clean = sanitizeErrorText(
    "HTTP request failed: fetch failed: getaddrinfo ENOTFOUND falla.invalid (https://falla.invalid/api)"
  );
  assert.doesNotMatch(clean, /falla\.invalid/);
  assert.match(clean, /ENOTFOUND/);
});
