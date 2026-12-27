import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildHeaders,
  resolveHost,
} from "../../plugins/transbank/steps/config";
import { parseStatus } from "../../plugins/transbank/steps/status";

// Shape from the SDK mock (TransbankDevelopers/transbank-sdk-nodejs, BSD-3),
// tests/mocks/webpay_data.ts.
const STATUS_MOCK = {
  vci: "TSY",
  amount: 1000.0,
  status: "AUTHORIZED",
  buy_order: "1643997337",
  session_id: "1134425622",
  card_detail: { card_number: "6623" },
  accounting_date: "0731",
  transaction_date: "2021-07-31T23:31:14.249Z",
  authorization_code: "1213",
  payment_type_code: "VD",
  response_code: 0,
  installments_number: 0,
};

test("hosts switch between integration and production", () => {
  assert.equal(resolveHost("integration"), "https://webpay3gint.transbank.cl");
  assert.equal(resolveHost(undefined), "https://webpay3gint.transbank.cl");
  assert.equal(resolveHost("production"), "https://webpay3g.transbank.cl");
});

test("headers carry the commerce code and the API key", () => {
  assert.deepEqual(buildHeaders("597055555532", "secret"), {
    "Content-Type": "application/json",
    "Tbk-Api-Key-Id": "597055555532",
    "Tbk-Api-Key-Secret": "secret",
  });
});

test("the Webpay answer is normalized", () => {
  const status = parseStatus(STATUS_MOCK);
  assert.equal(status.status, "AUTHORIZED");
  assert.equal(status.amount, 1000);
  assert.equal(status.buyOrder, "1643997337");
  assert.equal(status.cardNumber, "6623");
  assert.equal(status.authorizationCode, "1213");
  assert.equal(status.responseCode, 0);
});

test("an empty answer does not throw", () => {
  const status = parseStatus(undefined);
  assert.equal(status.status, "");
  assert.equal(status.responseCode, -1);
});
