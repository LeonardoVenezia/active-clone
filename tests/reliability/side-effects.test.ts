import assert from "node:assert/strict";
import test from "node:test";

import {
  decideRetry,
  retrySettingsFromConfig,
} from "../../lib/reliability/retry-policy";
import {
  accionConEfecto,
  motivoSinReintento,
  retrySettingsParaPaso,
} from "../../lib/reliability/side-effects";

/**
 * Corre el mismo bucle que usa el ejecutor de pasos: intenta, pregunta si
 * corresponde otro intento y para cuando no. Devuelve cuántas veces corrió.
 */
function correrConReintento(params: {
  actionType: string;
  config: Record<string, unknown>;
  errorText: string;
}): { intentos: number; motivo: string | undefined } {
  const settings = retrySettingsParaPaso(
    retrySettingsFromConfig(params.config),
    params.actionType,
    params.config
  );
  let intentos = 0;
  for (;;) {
    intentos += 1;
    const decision = decideRetry({
      settings,
      attemptsDone: intentos,
      errorText: params.errorText,
    });
    if (!decision.retry) {
      return { intentos, motivo: decision.reason };
    }
  }
}

test("un cobro con timeout no se ejecuta dos veces", () => {
  const resultado = correrConReintento({
    actionType: "mercadopago/create-payment-link",
    config: { retryEnabled: true, retryMaxAttempts: 5, retryDelaySeconds: 1 },
    errorText: "ETIMEDOUT: la conexión se cortó después de mandar el pedido",
  });
  assert.equal(resultado.intentos, 1);
  assert.equal(resultado.motivo, "disabled");
});

test("un reembolso con el reintento prendido tampoco se repite", () => {
  const resultado = correrConReintento({
    actionType: "mercadopago/refund-payment",
    config: { retryEnabled: true, retryMaxAttempts: 5 },
    errorText: "fetch failed",
  });
  assert.equal(resultado.intentos, 1);
});

test("una lectura sí se reintenta: el reintento sigue sirviendo", () => {
  const resultado = correrConReintento({
    actionType: "mercadopago/get-payment",
    config: { retryEnabled: true, retryMaxAttempts: 3, retryDelaySeconds: 1 },
    errorText: "ETIMEDOUT",
  });
  assert.equal(resultado.intentos, 3);
});

test("HTTP Request: un POST no se reintenta, un GET sí", () => {
  const post = correrConReintento({
    actionType: "HTTP Request",
    config: { retryEnabled: true, retryMaxAttempts: 3, method: "POST" },
    errorText: "ETIMEDOUT",
  });
  assert.equal(post.intentos, 1);

  const get = correrConReintento({
    actionType: "HTTP Request",
    config: { retryEnabled: true, retryMaxAttempts: 3, method: "GET" },
    errorText: "ETIMEDOUT",
  });
  assert.equal(get.intentos, 3);
});

test("HTTP Request con el método como lo guarda la interfaz (httpMethod)", () => {
  // El lienzo guarda el método en `httpMethod`: con `method` solo, un POST se
  // leía como GET y se reintentaba. Lo encontró la verificación en producción.
  const post = correrConReintento({
    actionType: "HTTP Request",
    config: {
      retryEnabled: true,
      retryMaxAttempts: 3,
      httpMethod: "POST",
      endpoint: "https://example.test/x",
    },
    errorText: "HTTP request failed with status 500:",
  });
  assert.equal(post.intentos, 1);

  const get = correrConReintento({
    actionType: "HTTP Request",
    config: {
      retryEnabled: true,
      retryMaxAttempts: 3,
      httpMethod: "GET",
      endpoint: "https://example.test/x",
    },
    errorText: "HTTP request failed with status 500:",
  });
  assert.equal(get.intentos, 3);
});

test("se clasifican como efecto las acciones que crean, mandan o cobran", () => {
  for (const id of [
    "mercadopago/create-payment-link",
    "mercadopago/refund-payment",
    "stripe/create-invoice",
    "arca/issue-invoice",
    "resend/send-email",
    "slack/send-message",
    "whatsapp/send-template",
    "enviopack/create-shipment",
    "github/create-issue",
    "linear/create-ticket",
    "blob/put",
    "composio/run-tool",
  ]) {
    assert.equal(accionConEfecto(id), true, `${id} debería ser efecto`);
  }
});

test("las lecturas no se marcan como efecto", () => {
  for (const id of [
    "mercadopago/get-payment",
    "mercadopago/search-payments",
    "stripe/list-payments",
    "github/list-issues",
    "enviopack/get-tracking",
    "firecrawl/scrape",
    "arca/lookup-taxpayer",
    "HTTP Request",
  ]) {
    assert.equal(accionConEfecto(id), false, `${id} no debería ser efecto`);
  }
});

test("el motivo le dice a la persona que revise si el cobro llegó", () => {
  const motivo = motivoSinReintento("mercadopago/create-payment-link") ?? "";
  assert.match(motivo, /duplicar/i);
  assert.match(motivo, /plata/i);
  assert.equal(motivoSinReintento("mercadopago/get-payment"), null);
});

test("el aviso aparece también en un HTTP Request POST", () => {
  // Sin la config, un POST se leía como GET y no salía el aviso.
  const post = motivoSinReintento("HTTP Request", { httpMethod: "POST" });
  assert.match(post ?? "", /No se reintenta solo/i);
  assert.equal(motivoSinReintento("HTTP Request", { httpMethod: "GET" }), null);
});
