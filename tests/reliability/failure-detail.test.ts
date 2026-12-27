import assert from "node:assert/strict";
import test from "node:test";

import {
  buildStepFailure,
  failingParameter,
  httpStatusFromError,
  serviceLabel,
  technicalReport,
} from "../../lib/reliability/failure-detail";

test("saca el status HTTP de los mensajes que usa la app", () => {
  assert.equal(
    httpStatusFromError("HTTP request failed with status 422: invalid body"),
    422
  );
  assert.equal(httpStatusFromError("Request failed with status code 500"), 500);
  assert.equal(httpStatusFromError("boom sin código"), undefined);
});

test("nombre legible del servicio", () => {
  assert.equal(serviceLabel("tiendanube/create-order"), "Tiendanube");
  assert.equal(serviceLabel("mercadopago/create-payment-link"), "Mercado Pago");
  assert.equal(serviceLabel("Fórmula"), undefined);
});

test("encuentra el parámetro que nombra el proveedor", () => {
  const parameter = failingParameter(
    'HTTP 400: {"message":"invalid value","param":"customerEmail"}',
    { customerEmail: "no-es-un-mail", amount: 100 }
  );
  assert.equal(parameter?.key, "customerEmail");
  assert.equal(parameter?.value, "no-es-un-mail");
});

test("encuentra el parámetro por su nombre dentro del mensaje", () => {
  const parameter = failingParameter(
    "HTTP request failed with status 400: el campo shippingPrice es obligatorio",
    { shippingPrice: 0, orderId: "123" }
  );
  assert.equal(parameter?.key, "shippingPrice");
});

test("no inventa un parámetro cuando el error no nombra ninguno", () => {
  const parameter = failingParameter("HTTP request failed with status 503", {
    orderId: "123",
  });
  assert.equal(parameter, undefined);
});

test("el error técnico completo se guarda sin recortar lo importante", () => {
  const failure = buildStepFailure({
    actionType: "tiendanube/create-order",
    actionLabel: "Crear pedido",
    error:
      'HTTP request failed with status 400: {"message":"invalid email","param":"customerEmail"}',
    stepInput: { customerEmail: "mal", total: 1500 },
    attempts: 2,
  });
  assert.equal(failure.service, "Tiendanube");
  assert.equal(failure.attempts, 2);
  assert.equal(failure.parameter?.key, "customerEmail");
  assert.equal(failure.provider?.status, 400);
  assert.match(failure.technical, /invalid email/);
  assert.equal(failure.retryable, false);
  const report = technicalReport(failure);
  assert.match(report, /Acción: tiendanube\/create-order/);
  assert.match(report, /Parámetro: customerEmail/);
  assert.match(report, /HTTP 400/);
});

test("el texto de negocio no repite el JSON del proveedor", () => {
  const failure = buildStepFailure({
    actionType: "mercadopago/create-payment-link",
    actionLabel: "Crear link de pago",
    error: 'HTTP request failed with status 401: {"error":"invalid_token"}',
    stepInput: { amount: 1000 },
  });
  assert.match(failure.business.title, /Mercado Pago/);
  assert.match(failure.business.hint, /Conexiones/);
  assert.doesNotMatch(failure.business.title, /invalid_token/);
  assert.doesNotMatch(failure.business.detail, /\{/);
});

test("traduce una caída del proveedor como algo pasajero", () => {
  const failure = buildStepFailure({
    actionType: "mercadopago/get-payment",
    actionLabel: "Consultar pago",
    error: "HTTP request failed with status 503: service unavailable",
  });
  assert.equal(failure.retryable, true);
  assert.match(failure.business.title, /problema propio|tardó|problema/i);
  assert.match(failure.business.hint, /reintentá/i);
});

test("crear un envío no se marca reintentable aunque la caída sea pasajera", () => {
  // Antes este caso esperaba lo contrario: el 503 es pasajero, pero un
  // create-shipment reintentado puede crear dos envíos y cobrar dos veces.
  const failure = buildStepFailure({
    actionType: "zipnova/create-shipment",
    actionLabel: "Crear envío",
    error: "HTTP request failed with status 503: service unavailable",
  });
  assert.equal(failure.retryable, false);
  assert.match(failure.business.title, /problema propio|tardó|problema/i);
});

test("traduce un dato faltante de un paso anterior", () => {
  const failure = buildStepFailure({
    actionType: "HTTP Request",
    actionLabel: "Avisar al cliente",
    error:
      'Loop "Enviar avisos": the step "abc" that produces the list was not found or did not run.',
  });
  assert.match(failure.business.title, /faltó un dato|no llegó/i);
});

test("no filtra credenciales en el valor del parámetro", () => {
  const failure = buildStepFailure({
    actionType: "HTTP Request",
    actionLabel: "Llamar API",
    error: "HTTP request failed with status 400: apiKey inválida",
    stepInput: { apiKey: "sk_live_1234567890" },
  });
  assert.equal(failure.parameter?.key, "apiKey");
  assert.doesNotMatch(failure.parameter?.value ?? "", /sk_live_1234567890/);
});

test("una falla de DNS se cuenta como red, no como dato inválido", () => {
  const failure = buildStepFailure({
    actionType: "HTTP Request",
    actionLabel: "Consultar servicio",
    error:
      "HTTP request failed: fetch failed: getaddrinfo ENOTFOUND falla.invalid",
  });
  assert.equal(failure.retryable, true);
  assert.match(failure.business.title, /No se pudo llegar/i);
  assert.match(failure.business.hint, /reintentá/i);
  // El técnico conserva el mensaje original, con el dominio.
  assert.match(failure.technical, /falla\.invalid/);
});

test("un paso con efecto no se marca como reintentable", () => {
  // El chip "Es una falla pasajera: se puede reintentar" no puede aparecer
  // al lado del aviso que dice que no se reintenta.
  const cobro = buildStepFailure({
    actionType: "mercadopago/create-payment-link",
    error: "ETIMEDOUT",
    stepInput: { title: "x", unitPrice: "10" },
  });
  assert.equal(cobro.retryable, false);

  const post = buildStepFailure({
    actionType: "HTTP Request",
    error: "HTTP request failed with status 500:",
    stepInput: { endpoint: "https://example.test/x", httpMethod: "POST" },
  });
  assert.equal(post.retryable, false);

  const lectura = buildStepFailure({
    actionType: "mercadopago/get-payment",
    error: "ETIMEDOUT",
  });
  assert.equal(lectura.retryable, true);
});
