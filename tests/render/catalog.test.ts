// Contratos de los componentes nuevos del catálogo (tarjeta y aviso): la
// especificación los acepta, el plan los resuelve y el resumen los describe.

import assert from "node:assert/strict";
import test from "node:test";
import { COMPONENT_TYPES } from "../../lib/render/catalog";
import { outlinePage, resolvePage } from "../../lib/render/resolve";
import { parsePageSpec } from "../../lib/render/spec";

function page(hijos: unknown[]): Record<string, unknown> {
  return {
    version: 1,
    titulo: "Panel",
    acciones: [],
    raiz: { tipo: "page", props: {}, hijos },
  };
}

test("tarjeta y aviso están en el catálogo", () => {
  assert.ok(COMPONENT_TYPES.includes("card"));
  assert.ok(COMPONENT_TYPES.includes("alert"));
});

test("una tarjeta con un texto adentro se valida y se resuelve", () => {
  const parsed = parsePageSpec(
    page([
      {
        tipo: "card",
        props: { titulo: "Resumen", descripcion: "Lo de hoy" },
        hijos: [{ tipo: "text", props: { texto: "Todo al día." } }],
      },
    ])
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    return;
  }
  const plan = resolvePage(parsed.spec, {});
  const card = plan.nodos[0];
  assert.equal(card.tipo, "card");
  assert.equal(card.tipo === "card" ? card.titulo : "", "Resumen");
  assert.equal(card.tipo === "card" ? card.hijos.length : 0, 1);
  assert.deepEqual(outlinePage(plan), [
    "Panel",
    "Tarjeta: Resumen",
    "  Todo al día.",
  ]);
});

test("el aviso conserva su tono y su título", () => {
  const parsed = parsePageSpec(
    page([
      {
        tipo: "alert",
        props: {
          tono: "aviso",
          titulo: "Falta configurar",
          texto: "La conexión con la tienda no está activa.",
        },
      },
    ])
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    return;
  }
  const plan = resolvePage(parsed.spec, {});
  const aviso = plan.nodos[0];
  assert.equal(aviso.tipo, "alert");
  assert.equal(aviso.tipo === "alert" ? aviso.tono : "", "aviso");
  assert.deepEqual(outlinePage(plan), [
    "Panel",
    "[aviso] Falta configurar: La conexión con la tienda no está activa.",
  ]);
});

test("un aviso sin texto no se valida", () => {
  const parsed = parsePageSpec(page([{ tipo: "alert", props: {} }]));
  assert.equal(parsed.ok, false);
  if (parsed.ok) {
    return;
  }
  assert.ok(parsed.errores.some((e) => e.ruta.endsWith("props.texto")));
});
