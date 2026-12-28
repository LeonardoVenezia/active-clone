import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSubscription } from "../../plugins/mercadopago/subscriptions";

test("una suscripcion sin plan arma auto_recurring", () => {
  const built = buildSubscription({
    reason: "Plan mensual",
    amount: "4999",
    currency: "ars",
    frequency: "1",
    frequencyType: "months",
    payerEmail: "ana@example.com",
  });
  assert.ok("body" in built);
  assert.equal(built.body.reason, "Plan mensual");
  assert.deepEqual(built.body.auto_recurring, {
    frequency: 1,
    frequency_type: "months",
    transaction_amount: 4999,
    currency_id: "ARS",
  });
  assert.equal(built.body.payer_email, "ana@example.com");
});

test("con plan asociado no hace falta motivo ni monto", () => {
  const built = buildSubscription({ planId: "2c9380847" });
  assert.ok("body" in built);
  assert.equal(built.body.preapproval_plan_id, "2c9380847");
  assert.equal(built.body.reason, undefined);
  assert.equal(built.body.auto_recurring, undefined);
});

test("los datos invalidos se rechazan", () => {
  assert.match((buildSubscription({}) as { error: string }).error, /motivo/u);
  assert.match(
    (buildSubscription({ reason: "x".repeat(61) }) as { error: string }).error,
    /60 caracteres/u
  );
  assert.match((buildSubscription({ reason: "Plan" }) as { error: string }).error, /monto/u);
  assert.match(
    (buildSubscription({ reason: "Plan", amount: "100", currency: "pesos" }) as { error: string }).error,
    /tres letras/u
  );
  assert.match(
    (buildSubscription({ reason: "Plan", amount: "100", currency: "ARS" }) as { error: string }).error,
    /frecuencia/u
  );
  assert.match(
    (
      buildSubscription({
        reason: "Plan",
        amount: "100",
        currency: "ARS",
        frequency: "1",
        frequencyType: "weeks",
      }) as { error: string }
    ).error,
    /days/u
  );
});
