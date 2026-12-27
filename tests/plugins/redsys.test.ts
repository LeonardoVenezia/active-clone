import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeMerchantParameters,
  encryptOrder,
  resolveUrl,
  signaturesMatch,
  signSha256,
  toCents,
} from "../../plugins/redsys/steps/crypto";

// Vector from redsys-easy (MIT, javiertury/redsys-easy), test/fixtures/rest/redirect.ts.
const MERCHANT_KEY = "sq7HjrUOBfKmC576ILgskD5srU870gJ7";
const ORDER = "0726qI3H7sZx";
const PARAMS =
  "eyJEU19NRVJDSEFOVF9UUkFOU0FDVElPTlRZUEUiOiIwIiwiRFNfTUVSQ0hBTlRfT1JERVIiOiIwNzI2cUkzSDdzWngiLCJEU19NRVJDSEFOVF9NRVJDSEFOVENPREUiOiI5OTkwMDg4ODEiLCJEU19NRVJDSEFOVF9URVJNSU5BTCI6IjEiLCJEU19NRVJDSEFOVF9BTU9VTlQiOiI0OTk5IiwiRFNfTUVSQ0hBTlRfQ1VSUkVOQ1kiOiI5NzgiLCJEU19NRVJDSEFOVF9NRVJDSEFOVFVSTCI6Imh0dHA6Ly93d3cucHJ1ZWJhLmNvbS91cmxOb3RpZmljYWNpb24ucGhwIiwiRFNfTUVSQ0hBTlRfVVJMT0siOiJodHRwOi8vd3d3LnBydWViYS5jb20vdXJsT0sucGhwIiwiRFNfTUVSQ0hBTlRfVVJMS08iOiJodHRwOi8vd3d3LnBydWViYS5jb20vdXJsS08ucGhwIn0=";
const SIGNATURE = "TyW+LIa2GZnhCPLM7JSPwbQn4ZjOvMO/KiIf4yJgwo8=";
const ENCRYPTED_ORDER = "GViV77kFjMPKVUcE9qxzlg==";

test("3DES of the order matches the Redsys vector", () => {
  assert.equal(
    Buffer.from(encryptOrder(MERCHANT_KEY, ORDER)).toString("base64"),
    ENCRYPTED_ORDER
  );
});

test("HMAC_SHA256_V1 signature matches the Redsys vector", async () => {
  assert.equal(await signSha256(MERCHANT_KEY, ORDER, PARAMS), SIGNATURE);
});

test("signature comparison accepts base64url and rejects a wrong one", () => {
  assert.equal(signaturesMatch(SIGNATURE, SIGNATURE), true);
  assert.equal(
    signaturesMatch(SIGNATURE, "52nPyUkyDws__OfMqDka_yN-arxzulELZC1TYTvvR0s="),
    false
  );
});

test("notification parameters decode to the expected order", () => {
  const decoded = decodeMerchantParameters(PARAMS);
  assert.equal(decoded.DS_MERCHANT_ORDER, ORDER);
  assert.equal(decoded.DS_MERCHANT_AMOUNT, "4999");
});

test("amounts convert to cents", () => {
  assert.equal(toCents("10.50"), 1050);
  assert.equal(toCents("10,50"), 1050);
  assert.equal(toCents("0"), null);
  assert.equal(toCents(""), null);
});

test("environment picks the right gateway", () => {
  assert.equal(
    resolveUrl("production"),
    "https://sis.redsys.es/sis/realizarPago"
  );
  assert.equal(
    resolveUrl("sandbox"),
    "https://sis-t.redsys.es:25443/sis/realizarPago"
  );
});
