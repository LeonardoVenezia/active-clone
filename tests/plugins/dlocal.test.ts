import assert from "node:assert/strict";
import { test } from "node:test";
import {
  API_VERSION,
  authorizationHeader,
  formatDate,
  resolveBaseUrl,
  resolveEnvironment,
  signRequest,
} from "../../plugins/dlocal/steps/crypto";

// Values from dLocal's starter code (github.com/dlocal/starter-code-examples,
// Python and Go examples): login 1955gdod, trans key j81xh5, secret
// secretKey123, date 2022-11-24T15:42:57.130Z. The expected signatures were
// computed independently with Python's hmac/hashlib.
const LOGIN = "1955gdod";
const SECRET = "secretKey123";
const DATE = "2022-11-24T15:42:57.130Z";

test("the signature is the hex HMAC-SHA256 of login + date + body", async () => {
  assert.equal(
    await signRequest(LOGIN, DATE, SECRET, ""),
    "98211fe059efc3606b831a1c30a3c6d7448e598b515a15456ae9ebc157314aa2"
  );
});

test("the body is part of the signature", async () => {
  assert.equal(
    await signRequest(LOGIN, DATE, SECRET, '{"amount":100}'),
    "15f93350870a2597661d4ff90e99a472a72f0850030b74f1604351596f0d5198"
  );
});

test("a different date gives a different signature", async () => {
  const one = await signRequest(LOGIN, DATE, SECRET, "");
  const two = await signRequest(LOGIN, "2022-11-24T15:42:58.130Z", SECRET, "");
  assert.notEqual(one, two);
});

test("the authorization header carries the version and the signature", () => {
  assert.equal(
    authorizationHeader("abc"),
    "V2-HMAC-SHA256, Signature: abc"
  );
});

test("environments map to their hosts and the API version is 2.1", () => {
  assert.equal(resolveBaseUrl("production"), "https://api.dlocal.com");
  assert.equal(resolveBaseUrl("sandbox"), "https://sandbox.dlocal.com");
  assert.equal(resolveBaseUrl(undefined), "https://sandbox.dlocal.com");
  assert.equal(resolveEnvironment("cualquier-cosa"), "sandbox");
  assert.equal(API_VERSION, "2.1");
});

test("dates are ISO8601 in UTC with milliseconds", () => {
  assert.equal(formatDate(new Date("2022-11-24T15:42:57.130Z")), DATE);
});
