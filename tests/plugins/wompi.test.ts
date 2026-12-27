import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildHeaders,
  parseTransaction,
  resolveBaseUrl,
} from "../../plugins/wompi/steps/api";

test("sandbox and production hosts", () => {
  assert.equal(resolveBaseUrl(undefined), "https://sandbox.wompi.co/v1");
  assert.equal(resolveBaseUrl("production"), "https://production.wompi.co/v1");
});

test("headers carry the bearer key", () => {
  assert.deepEqual(buildHeaders("pub_test_123"), {
    "Content-Type": "application/json",
    Authorization: "Bearer pub_test_123",
  });
});

test("the transaction answer is normalized", () => {
  const transaction = parseTransaction({
    data: {
      id: "1234-5678",
      status: "APPROVED",
      reference: "pedido-1",
      amount_in_cents: 5_000_000,
      currency: "COP",
      payment_method_type: "CARD",
      status_message: "Aprobada",
    },
  });

  assert.equal(transaction.id, "1234-5678");
  assert.equal(transaction.status, "APPROVED");
  assert.equal(transaction.amountInCents, 5_000_000);
});

test("an empty answer does not throw", () => {
  const transaction = parseTransaction(undefined);
  assert.equal(transaction.id, "");
  assert.equal(transaction.amountInCents, 0);
});
