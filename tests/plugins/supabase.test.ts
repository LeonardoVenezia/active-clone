import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildFilters,
  parseJsonBody,
  parseRows,
  parseTable,
  projectUrl,
} from "../../plugins/supabase/api";

test("la URL del proyecto se arma con la referencia o la URL completa", () => {
  assert.equal(
    projectUrl("abcdwxyzabcdefgh"),
    "https://abcdwxyzabcdefgh.supabase.co"
  );
  assert.equal(
    projectUrl("https://abcdwxyzabcdefgh.supabase.co/rest/v1"),
    "https://abcdwxyzabcdefgh.supabase.co"
  );
  for (const value of [undefined, "", "corto", "con espacio"]) {
    assert.equal(projectUrl(value), null);
  }
});

test("el nombre de tabla se valida", () => {
  assert.equal(parseTable("pedidos"), "pedidos");
  assert.equal(parseTable("public.pedidos"), null);
  assert.equal(parseTable("1tabla"), null);
  assert.equal(parseTable(""), null);
});

test("los filtros se vuelven sintaxis de PostgREST", () => {
  const filters = buildFilters(
    '{"estado":"pendiente","tienda_id":7,"borrado":null}'
  );
  assert.ok(filters);
  assert.equal(filters?.get("estado"), "eq.pendiente");
  assert.equal(filters?.get("tienda_id"), "eq.7");
  assert.equal(filters?.get("borrado"), "is.null");
  assert.equal(buildFilters("")?.toString(), "");
  assert.equal(buildFilters("{"), null);
  assert.equal(buildFilters("[1,2]"), null);
  assert.equal(buildFilters('{"mal nombre":1}'), null);
});

test("el cuerpo JSON se valida", () => {
  assert.deepEqual(parseJsonBody('{"a":1}'), { a: 1 });
  assert.equal(parseJsonBody("["), null);
  assert.equal(parseJsonBody("[1]"), null);
  assert.equal(parseJsonBody(""), null);
});

test("las filas se normalizan y toleran payloads raros", () => {
  assert.deepEqual(parseRows([{ a: 1 }, null, "x"]), [{ a: 1 }, {}, {}]);
  assert.deepEqual(parseRows(null), []);
  assert.deepEqual(parseRows({ a: 1 }), []);
});
