import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHeaders, parseCharge } from "../../plugins/culqi/steps/api";

test("headers carry the bearer key", () => {
  assert.deepEqual(buildHeaders("sk_test_123"), {
    "Content-Type": "application/json",
    Authorization: "Bearer sk_test_123",
  });
});

test("the charge answer is normalized", () => {
  const charge = parseCharge({
    id: "chr_test_123",
    outcome: { type: "venta_exitosa" },
    amount: 1000,
    currency_code: "PEN",
    email: "comprador@example.com",
    reference_code: "ref-1",
  });

  assert.equal(charge.id, "chr_test_123");
  assert.equal(charge.outcome, "venta_exitosa");
  assert.equal(charge.amount, 1000);
  assert.equal(charge.currencyCode, "PEN");
});

test("an empty answer does not throw", () => {
  const charge = parseCharge(undefined);
  assert.equal(charge.id, "");
  assert.equal(charge.amount, 0);
});
