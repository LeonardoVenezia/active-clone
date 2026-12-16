// Contratos del plan resuelto (lib/render/resolve.ts): formato de celdas,
// filas, stats por conteo y resumen en texto.

import assert from "node:assert/strict";
import test from "node:test";
import type { PageData } from "../../lib/render/resolve";
import { formatCell, outlinePage, resolvePage } from "../../lib/render/resolve";
import { parsePageSpec } from "../../lib/render/spec";
import { stockPage } from "./fixture";

function data(): PageData {
  return {
    productos: {
      coleccion: "productos",
      total: 12,
      campos: [
        { name: "sku", type: "texto", required: true },
        { name: "stock", type: "numero", required: false },
      ],
      filas: [
        {
          clave: "SKU-1",
          valor: { sku: "SKU-1", stock: 3, estado: "reponer" },
          actualizado: "2026-12-16T12:00:00.000Z",
        },
        {
          clave: "SKU-2",
          valor: { sku: "SKU-2", stock: 0, estado: null },
          actualizado: "2026-12-16T12:05:00.000Z",
        },
      ],
    },
  };
}

test("formatCell: números, fechas, booleanos, vacíos y objetos", () => {
  assert.equal(formatCell(1234.5), "1.234,5");
  assert.equal(formatCell(0), "0");
  assert.equal(formatCell(true), "sí");
  assert.equal(formatCell(false), "no");
  assert.equal(formatCell(null), "—");
  assert.equal(formatCell(""), "—");
  assert.equal(formatCell("2026-12-16"), "16/12/2026");
  assert.equal(
    formatCell("2026-12-16T15:30:00.000Z"),
    "16/12/2026, 03:30 p. m."
  );
  assert.equal(formatCell({ a: 1 }), '{"a":1}');
  assert.equal(formatCell("x".repeat(300)).length, 201);
});

test("resolvePage arma tabla, stat por conteo, formulario y botón", () => {
  const parsed = parsePageSpec(stockPage());
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    return;
  }
  const plan = resolvePage(parsed.spec, data());
  assert.equal(plan.titulo, "Stock bajo");
  assert.equal(plan.subtitulo, "Productos por debajo del mínimo");
  assert.deepEqual(
    plan.nodos.map((n) => n.tipo),
    ["stat", "table", "form", "button"]
  );
  const stat = plan.nodos[0];
  assert.equal(stat.tipo === "stat" ? stat.valor : "", "12");
  const table = plan.nodos[1];
  assert.equal(table.tipo, "table");
  if (table.tipo === "table") {
    assert.deepEqual(
      table.columnas.map((c) => c.etiqueta),
      ["SKU", "Stock", "Estado"]
    );
    assert.deepEqual(table.filas[0].celdas, ["SKU-1", "3", "reponer"]);
    assert.deepEqual(table.filas[1].celdas, ["SKU-2", "0", "—"]);
    assert.deepEqual(
      table.acciones.map((a) => a.texto),
      ["Reponer", "Descartar"]
    );
  }
  const form = plan.nodos[2];
  assert.equal(form.tipo, "form");
  if (form.tipo === "form") {
    assert.equal(form.accion, "guardar_producto");
    assert.deepEqual(
      form.campos.map((c) => c.name),
      ["sku", "stock"]
    );
    assert.deepEqual(
      form.etiquetas.map((e) => e.etiqueta),
      ["SKU", "Stock", "Estado"]
    );
  }
});

test("una colección sin datos se dibuja como vacío, no como error", () => {
  const parsed = parsePageSpec(stockPage());
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    return;
  }
  const plan = resolvePage(parsed.spec, {});
  const table = plan.nodos[1];
  assert.equal(table.tipo, "table");
  if (table.tipo === "table") {
    assert.equal(table.filas.length, 0);
    assert.equal(table.vacio, "Todavía no hay productos.");
  }
  const stat = plan.nodos[0];
  assert.equal(stat.tipo === "stat" ? stat.valor : "", "0");
  const form = plan.nodos[2];
  assert.equal(form.tipo === "form" ? form.campos.length : -1, 0);
});

test("outlinePage resume lo que ve la persona", () => {
  const parsed = parsePageSpec(stockPage());
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    return;
  }
  const lines = outlinePage(resolvePage(parsed.spec, data()));
  assert.equal(lines[0], "Stock bajo");
  assert.ok(lines.includes("Productos: 12"));
  assert.ok(lines.some((l) => l.includes("SKU-1 | 3 | reponer")));
  assert.ok(lines.some((l) => l.startsWith("Formulario: SKU (texto)")));
  assert.ok(lines.includes("Botón: Revisar stock"));
});
