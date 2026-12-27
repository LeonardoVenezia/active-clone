import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contactBody,
  normalizeEmail,
  parseContact,
  parseContacts,
} from "../../plugins/hubspot/api";

test("el email se normaliza y se valida", () => {
  assert.equal(normalizeEmail(" ANA@Correo.COM "), "ana@correo.com");
  for (const value of [undefined, "", "ana", "ana@correo"]) {
    assert.equal(normalizeEmail(value), null);
  }
});

test("el cuerpo del contacto omite los campos vacios", () => {
  assert.deepEqual(contactBody({ email: "ana@correo.com" }), {
    properties: { email: "ana@correo.com" },
  });
  assert.deepEqual(
    contactBody({
      email: "ana@correo.com",
      firstName: "Ana",
      lastName: "",
      phone: " ",
    }),
    { properties: { email: "ana@correo.com", firstname: "Ana" } }
  );
});

test("el contacto se normaliza y tolera payloads raros", () => {
  const contact = parseContact({
    id: "c1",
    properties: { email: "ana@correo.com", firstname: "Ana" },
  });
  assert.equal(contact.firstName, "Ana");
  assert.deepEqual(parseContact(null), {
    id: "",
    email: "",
    firstName: "",
    lastName: "",
    phone: "",
  });
  assert.equal(parseContacts({ results: [{ id: "x" }] }).length, 1);
  assert.deepEqual(parseContacts(null), []);
});
