import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOrder } from "../../plugins/conekta/steps/api";

test("the order answer is normalized", () => {
  const order = parseOrder({
    id: "ord_123",
    status: "paid",
    amount: 19_900,
    currency: "MXN",
    payment_status: "paid",
    checkout: { url: "https://pay.conekta.com/link/123" },
  });

  assert.equal(order.id, "ord_123");
  assert.equal(order.status, "paid");
  assert.equal(order.amount, 19_900);
  assert.equal(order.currency, "MXN");
  assert.equal(order.checkoutUrl, "https://pay.conekta.com/link/123");
});

test("an empty answer does not throw", () => {
  const order = parseOrder(undefined);
  assert.equal(order.id, "");
  assert.equal(order.amount, 0);
  assert.equal(order.checkoutUrl, "");
});
