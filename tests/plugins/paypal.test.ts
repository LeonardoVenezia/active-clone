import assert from "node:assert/strict";
import { test } from "node:test";
import {
  basicAuth,
  buildOrder,
  hasPaypalCredentials,
  parseOrder,
  parseRefund,
  paypalError,
  resolveEnv,
} from "../../plugins/paypal/api";

test("el Basic auth sale en base64 sin Buffer", () => {
  const header = basicAuth({ PAYPAL_CLIENT_ID: "abc", PAYPAL_CLIENT_SECRET: "123" });
  assert.equal(header, `Basic ${btoa("abc:123")}`);
  assert.match(header, /^Basic [A-Za-z0-9+/=]+$/u);
});

test("el entorno cae en sandbox salvo que diga live", () => {
  assert.equal(resolveEnv(undefined), "sandbox");
  assert.equal(resolveEnv(""), "sandbox");
  assert.equal(resolveEnv("LIVE"), "live");
  assert.equal(resolveEnv("produccion"), "sandbox");
});

test("las credenciales piden client id y secret", () => {
  assert.equal(hasPaypalCredentials({ PAYPAL_CLIENT_ID: "a" }), false);
  assert.equal(hasPaypalCredentials({ PAYPAL_CLIENT_ID: "a", PAYPAL_CLIENT_SECRET: "b" }), true);
});

test("la orden se arma con monto y moneda validos", () => {
  const ok = buildOrder({ amount: "45.99", currency: "usd", description: "Pedido 1", reference: "r-1" });
  assert.ok("body" in ok);
  assert.equal(ok.body.intent, "CAPTURE");
  const units = ok.body.purchase_units as Record<string, unknown>[];
  assert.deepEqual(units[0].amount, { currency_code: "USD", value: "45.99" });
  assert.equal(units[0].custom_id, "r-1");

  assert.match((buildOrder({ amount: "0", currency: "USD" }) as { error: string }).error, /mayor a 0/u);
  assert.match((buildOrder({ amount: "45.999", currency: "USD" }) as { error: string }).error, /dos decimales/u);
  assert.match((buildOrder({ amount: "10", currency: "dolares" }) as { error: string }).error, /tres letras/u);
  assert.match((buildOrder({}) as { error: string }).error, /monto/u);
});

test("la orden capturada se normaliza con su captureId y su link", () => {
  const order = parseOrder({
    id: "5O1",
    status: "COMPLETED",
    purchase_units: [{ amount: { currency_code: "USD", value: "45.99" } }],
    payments: { captures: [{ id: "CAP-1", amount: { currency_code: "USD", value: "45.99" } }] },
    links: [{ rel: "approve", href: "https://paypal.com/approve" }],
  });
  assert.equal(order.id, "5O1");
  assert.equal(order.amount, 45.99);
  assert.equal(order.captureId, "CAP-1");
  assert.equal(order.approveUrl, "https://paypal.com/approve");
  assert.equal(parseOrder(null).id, "");
});

test("el reembolso se normaliza", () => {
  const refund = parseRefund({ id: "RF-1", status: "COMPLETED", amount: { value: "45.99", currency_code: "USD" } });
  assert.equal(refund.id, "RF-1");
  assert.equal(refund.amount, 45.99);
  assert.equal(parseRefund({}).status, "");
});

test("el error de PayPal se lee en sus dos formas", () => {
  assert.equal(
    paypalError({ error: "invalid_client", error_description: "Client Authentication failed" }),
    "Client Authentication failed (invalid_client)"
  );
  assert.equal(
    paypalError({ name: "INVALID_REQUEST", details: [{ issue: "INVALID_PARAMETER_VALUE", description: "El monto es invalido" }] }),
    "El monto es invalido (INVALID_PARAMETER_VALUE)"
  );
  assert.equal(paypalError(null), "");
});
