import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizeEmail,
  parseListIds,
  parseRecipients,
} from "../../plugins/brevo/api";

test("los destinatarios se separan y aceptan nombre", () => {
  assert.deepEqual(parseRecipients("ana@correo.com, luis@correo.com"), [
    { email: "ana@correo.com" },
    { email: "luis@correo.com" },
  ]);
  assert.deepEqual(parseRecipients("Ana Perez <ana@correo.com>"), [
    { email: "ana@correo.com", name: "Ana Perez" },
  ]);
});

test("un destinatario sin arroba se descarta", () => {
  assert.deepEqual(parseRecipients("no es un mail"), []);
  assert.deepEqual(parseRecipients(undefined), []);
  assert.deepEqual(parseRecipients(""), []);
});

test("el email se normaliza y se valida", () => {
  assert.equal(normalizeEmail("  ANA@Correo.COM "), "ana@correo.com");
  for (const value of [
    undefined,
    "",
    "ana",
    "ana@",
    "ana@correo",
    "a b@c.com",
  ]) {
    assert.equal(normalizeEmail(value), null);
  }
});

test("los IDs de lista se limpian", () => {
  assert.deepEqual(parseListIds("3, 7"), [3, 7]);
  assert.deepEqual(parseListIds("3 7;x"), [3, 7]);
  assert.deepEqual(parseListIds("-1, 0, 2"), [2]);
  assert.deepEqual(parseListIds(undefined), []);
});
