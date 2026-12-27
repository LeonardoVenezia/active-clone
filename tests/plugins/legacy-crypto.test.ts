// The step sandbox has no node:crypto, so MD5 and 3DES are implemented here.
// These tests check them against node:crypto, which is the reference.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import { desEde3CbcEncrypt, md5Hex } from "../../lib/steps/legacy-crypto";
import { sha256Base64, sha256Hex } from "../../lib/steps/signatures";

test("md5Hex matches node:crypto", () => {
  for (const value of ["", "abc", "apiKey~508029~ref1~100.00~COP", "ñandú €"]) {
    assert.equal(
      md5Hex(value),
      crypto.createHash("md5").update(value).digest("hex")
    );
  }
});

test("md5Hex matches node:crypto on long input", () => {
  const value = "a".repeat(1000);
  assert.equal(
    md5Hex(value),
    crypto.createHash("md5").update(value).digest("hex")
  );
});

test("3DES-CBC matches node:crypto for 16 and 24 byte keys", () => {
  for (const keyLength of [16, 24]) {
    for (let index = 0; index < 4; index += 1) {
      const key = crypto.randomBytes(keyLength);
      const data = crypto.randomBytes(8 * (index + 1));
      const reference = crypto
        .createCipheriv(
          keyLength === 16 ? "des-ede-cbc" : "des-ede3-cbc",
          key,
          Buffer.alloc(8)
        )
        .update(data);
      const mine = Buffer.from(
        desEde3CbcEncrypt(new Uint8Array(key), new Uint8Array(data))
      );
      assert.equal(mine.toString("hex"), reference.toString("hex"));
    }
  }
});

test("sha256 helpers match node:crypto", async () => {
  const value = "ref-1|100|COP|secret";
  assert.equal(
    await sha256Hex(value),
    crypto.createHash("sha256").update(value).digest("hex")
  );
  assert.equal(
    await sha256Base64(value),
    crypto.createHash("sha256").update(value).digest("base64")
  );
});
