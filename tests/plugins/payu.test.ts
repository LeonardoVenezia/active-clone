import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseTransaction,
  resolveApiUrl,
  resolveCheckoutUrl,
  signatureSource,
} from "../../plugins/payu/steps/api";

test("sandbox and production URLs", () => {
  assert.match(resolveApiUrl("sandbox"), /sandbox\.api\.payulatam\.com/);
  assert.match(resolveApiUrl("production"), /^https:\/\/api\.payulatam\.com/);
  assert.match(
    resolveCheckoutUrl(undefined),
    /sandbox\.checkout\.payulatam\.com/
  );
});

test("the signature source is apiKey~merchant~reference~amount~currency", () => {
  assert.equal(
    signatureSource("key", "508029", "pedido-1", "50000.00", "COP"),
    "key~508029~pedido-1~50000.00~COP"
  );
});

test("the transaction answer is normalized", () => {
  const result = parseTransaction({
    transactionResponse: {
      transactionId: "abc-123",
      state: "APPROVED",
      responseCode: "1",
      responseMessage: "Aprobada",
      authorizationCode: "999",
    },
    transaction: {
      order: {
        referenceCode: "pedido-1",
        additionalValues: { TX_VALUE: { value: 50_000, currency: "COP" } },
      },
    },
  });

  assert.equal(result.id, "abc-123");
  assert.equal(result.state, "APPROVED");
  assert.equal(result.referenceCode, "pedido-1");
  assert.equal(result.value, 50_000);
});

test("an empty answer does not throw", () => {
  const result = parseTransaction(undefined);
  assert.equal(result.id, "");
  assert.equal(result.value, 0);
});
