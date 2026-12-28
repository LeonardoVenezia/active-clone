// Reglas de campo (lib/datos/fields.ts): un campo sin reglas se valida como
// siempre, y con reglas se aplican al guardar, no al leer lo que ya existe.

import assert from "node:assert/strict";
import test from "node:test";
import {
  type FieldDef,
  isValidFieldList,
  validateAgainstFields,
  validRules,
} from "../../lib/datos/fields";

const texto = (rules?: FieldDef["rules"]): FieldDef => ({
  name: "nombre",
  type: "texto",
  required: false,
  ...(rules ? { rules } : {}),
});
const numero = (rules?: FieldDef["rules"]): FieldDef => ({
  name: "stock",
  type: "numero",
  required: false,
  ...(rules ? { rules } : {}),
});

test("un campo sin reglas se valida como siempre", () => {
  const r = validateAgainstFields([texto()], { nombre: "Remera" });
  assert.equal(r.ok, true);
});

test("maxLength recorta el largo permitido", () => {
  const fields = [texto({ maxLength: 5 })];
  assert.equal(validateAgainstFields(fields, { nombre: "Cinco" }).ok, true);
  const largo = validateAgainstFields(fields, { nombre: "Seis!!" });
  assert.equal(largo.ok, false);
  assert.match(largo.ok ? "" : largo.error, /hasta 5 caracteres/);
});

test("opciones cierra el campo a una lista", () => {
  const fields = [texto({ opciones: ["pendiente", "listo"] })];
  assert.equal(validateAgainstFields(fields, { nombre: "listo" }).ok, true);
  const otro = validateAgainstFields(fields, { nombre: "otro" });
  assert.equal(otro.ok, false);
  assert.match(otro.ok ? "" : otro.error, /pendiente, listo/);
});

test("min, max y entero se aplican a los números", () => {
  const fields = [numero({ min: 0, max: 10, entero: true })];
  assert.equal(validateAgainstFields(fields, { stock: 7 }).ok, true);
  assert.equal(validateAgainstFields(fields, { stock: 11 }).ok, false);
  assert.equal(validateAgainstFields(fields, { stock: -1 }).ok, false);
  assert.equal(validateAgainstFields(fields, { stock: 7.5 }).ok, false);
});

test("formato email y url", () => {
  const mail = [texto({ formato: "email" })];
  assert.equal(validateAgainstFields(mail, { nombre: "a@b.com" }).ok, true);
  assert.equal(validateAgainstFields(mail, { nombre: "a@b" }).ok, false);
  const url = [texto({ formato: "url" })];
  assert.equal(
    validateAgainstFields(url, { nombre: "https://x.com/a" }).ok,
    true
  );
  assert.equal(validateAgainstFields(url, { nombre: "x.com" }).ok, false);
});

test("validRules rechaza reglas que no van con el tipo", () => {
  assert.equal(validRules({ min: 1 }, "texto").ok, false);
  assert.equal(validRules({ maxLength: 5 }, "numero").ok, false);
  assert.equal(validRules({ opciones: ["a"] }, "booleano").ok, false);
  assert.equal(validRules({ min: 5, max: 1 }, "numero").ok, false);
  assert.equal(validRules({}, "texto").ok, true);
});

test("una lista de campos con reglas válidas pasa, y con reglas rotas no", () => {
  assert.equal(isValidFieldList([texto({ maxLength: 10 })]), true);
  assert.equal(isValidFieldList([texto({ min: 2 })]), false);
  assert.equal(isValidFieldList([numero({ min: 0, max: 9 })]), true);
});

test("el campo obligatorio sigue mandando por encima de las reglas", () => {
  const fields: FieldDef[] = [
    {
      name: "email",
      type: "texto",
      required: true,
      rules: { formato: "email" },
    },
  ];
  const falta = validateAgainstFields(fields, {});
  assert.equal(falta.ok, false);
  assert.match(falta.ok ? "" : falta.error, /obligatorio/);
});
