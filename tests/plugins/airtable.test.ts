import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseBaseId,
  parseFields,
  parseRecord,
  parseRecords,
  parseTableName,
} from "../../plugins/airtable/api";

test("el ID de la base se acepta pelado o desde la URL", () => {
  const id = "appABCDEFGHIJKLMNOP";
  assert.equal(parseBaseId(id), id);
  assert.equal(parseBaseId(`https://airtable.com/${id}/tblXYZ/viw123`), id);
  assert.equal(parseBaseId("Pedidos"), null);
  assert.equal(parseBaseId(undefined), null);
});

test("la tabla se acepta por nombre o por ID", () => {
  assert.equal(parseTableName("Pedidos"), "Pedidos");
  assert.equal(
    parseTableName("https://airtable.com/appX/tblABCDEFGHIJKLMNOP/viw1"),
    "tblABCDEFGHIJKLMNOP"
  );
  assert.equal(parseTableName("  "), null);
});

test("los campos invalidos devuelven null", () => {
  assert.equal(parseFields("{"), null);
  assert.equal(parseFields("[1,2]"), null);
  assert.equal(parseFields(""), null);
  assert.deepEqual(parseFields('{"a":1}'), { a: 1 });
});

test("el registro se normaliza y tolera payloads raros", () => {
  assert.deepEqual(
    parseRecord({ id: "rec1", createdTime: "t", fields: { A: 1 } }),
    {
      id: "rec1",
      createdTime: "t",
      fields: { A: 1 },
    }
  );
  assert.deepEqual(parseRecord(null), { id: "", createdTime: "", fields: {} });
  assert.deepEqual(parseRecords({ records: [{ id: "rec1" }] }).length, 1);
  assert.deepEqual(parseRecords("nada"), []);
});
