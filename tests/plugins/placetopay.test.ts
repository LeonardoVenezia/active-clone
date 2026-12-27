import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import {
  buildAuth,
  resolveBaseUrl,
  resolveEnvironment,
} from "../../plugins/placetopay/steps/auth";

test("the tranKey is base64 of sha256(nonce + seed + secretKey)", async () => {
  const auth = await buildAuth("login-de-prueba", "secreto", {
    seed: "2026-12-27T12:00:00+00:00",
    nonce: "abc123",
  });

  const expected = crypto
    .createHash("sha256")
    .update("abc1232026-12-27T12:00:00+00:00secreto")
    .digest("base64");

  assert.equal(auth.tranKey, expected);
  assert.equal(auth.login, "login-de-prueba");
  assert.equal(auth.seed, "2026-12-27T12:00:00+00:00");
  assert.equal(auth.nonce, Buffer.from("abc123", "utf8").toString("base64"));
});

test("a fresh auth uses a random nonce and a seed with offset", async () => {
  const one = await buildAuth("login", "secreto");
  const two = await buildAuth("login", "secreto");
  assert.notEqual(one.nonce, two.nonce);
  assert.match(one.seed, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/);
});

test("environments map to their base URLs", () => {
  assert.equal(
    resolveBaseUrl("colombia_test"),
    "https://test.placetopay.com/rest"
  );
  assert.equal(
    resolveBaseUrl("ecuador_test"),
    "https://test.placetopay.ec/rest"
  );
  assert.equal(
    resolveBaseUrl("colombia"),
    "https://checkout.placetopay.com/rest"
  );
  assert.equal(resolveBaseUrl(undefined), "https://test.placetopay.com/rest");
  assert.equal(resolveEnvironment("cualquier-cosa"), "colombia_test");
});
