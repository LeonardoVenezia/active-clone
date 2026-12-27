import assert from "node:assert/strict";
import { test } from "node:test";
import {
  apiBase,
  dataCenter,
  normalizeEmail,
  parseMember,
  parseMembers,
} from "../../plugins/mailchimp/api";

test("el datacenter sale del sufijo de la key", () => {
  assert.equal(dataCenter("abc123-us10"), "us10");
  assert.equal(dataCenter("abc123-us21"), "us21");
  assert.equal(dataCenter("sin-sufijo"), null);
  assert.equal(apiBase("abc-us10"), "https://us10.api.mailchimp.com/3.0");
  assert.equal(apiBase("abc"), null);
});

test("el email se normaliza y se valida", () => {
  assert.equal(normalizeEmail(" ANA@Correo.COM "), "ana@correo.com");
  for (const value of [undefined, "", "ana", "ana@correo"]) {
    assert.equal(normalizeEmail(value), null);
  }
});

test("el contacto se normaliza y tolera payloads raros", () => {
  const member = parseMember({
    id: "m1",
    email_address: "ana@correo.com",
    status: "subscribed",
    merge_fields: { FNAME: "Ana", LNAME: "Perez" },
    tags: [{ name: "vip" }],
  });
  assert.equal(member.email, "ana@correo.com");
  assert.equal(member.firstName, "Ana");
  assert.equal(member.tagsCount, 1);
  assert.deepEqual(parseMember(null), {
    id: "",
    email: "",
    status: "",
    tagsCount: 0,
    firstName: "",
    lastName: "",
  });
  assert.deepEqual(parseMembers({ members: [{ id: "x" }] }).length, 1);
  assert.deepEqual(parseMembers(null), []);
});
