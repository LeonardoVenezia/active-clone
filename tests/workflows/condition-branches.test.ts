// Las dos salidas del Condition. Idioma viejo: las aristas salen sin handle y
// corre todo lo conectado cuando la condición es verdadera (nada cuando es
// falsa). Idioma nuevo: cada arista sale por "true" o "false" y corre sólo la
// rama que coincide. Ver lib/condition-branches.ts.

import assert from "node:assert/strict";
import test from "node:test";

import {
  conditionTargets,
  edgeConditionBranch,
  splitConditionEdges,
} from "../../lib/condition-branches.ts";

// Flujo real de producción "Alta de pedido" (cuenta demo, 6 nodos, 5 aristas),
// copiado tal cual: t -> d -> p -> r -> c (Condition "Quedo en cero") -> e.
// Todas las aristas salen sin handle: es el idioma viejo.
const FLUJO_VIEJO = {
  conditionId: "c",
  nodes: ["t", "d", "p", "r", "c", "e"],
  edges: [
    { source: "t", target: "d" },
    { source: "d", target: "p" },
    { source: "p", target: "r" },
    { source: "r", target: "c" },
    { source: "c", target: "e" },
  ],
};

/** Recorrido mínimo del motor: en un Condition sigue sólo la rama que salió. */
function corre(
  edges: { source: string; target: string; sourceHandle?: string | null }[],
  start: string,
  conditionId: string,
  conditionResult: boolean
): Set<string> {
  const done = new Set<string>();
  const visit = (id: string) => {
    if (done.has(id)) {
      return;
    }
    done.add(id);
    const next =
      id === conditionId
        ? conditionTargets(edges, id, conditionResult).active
        : edges.filter((e) => e.source === id).map((e) => e.target);
    for (const target of next) {
      visit(target);
    }
  };
  visit(start);
  return done;
}

test("un flujo viejo real corre igual: verdadera sigue, falsa saltea el hijo", () => {
  const { edges, conditionId } = FLUJO_VIEJO;

  const verdadera = corre(edges, "t", conditionId, true);
  assert.deepEqual([...verdadera].sort(), ["c", "d", "e", "p", "r", "t"]);

  const falsa = corre(edges, "t", conditionId, false);
  assert.deepEqual([...falsa].sort(), ["c", "d", "p", "r", "t"]);
});

test("idioma viejo con dos hijos: con la condición verdadera corren los dos", () => {
  const edges = [
    { source: "cond", target: "a" },
    { source: "cond", target: "b" },
  ];
  const split = splitConditionEdges(edges, "cond");
  assert.equal(split.legacy, true);
  assert.deepEqual(split.onTrue, ["a", "b"]);
  assert.deepEqual(split.onFalse, []);

  const verdadera = conditionTargets(edges, "cond", true);
  assert.deepEqual(verdadera.active, ["a", "b"]);
  assert.deepEqual(verdadera.inactive, []);

  const falsa = conditionTargets(edges, "cond", false);
  assert.deepEqual(falsa.active, []);
  assert.deepEqual(falsa.inactive, ["a", "b"]);
});

test("dos salidas: cada rama corre sólo cuando su handle coincide", () => {
  const edges = [
    { source: "cond", target: "si-1", sourceHandle: "true" },
    { source: "cond", target: "si-2", sourceHandle: "true" },
    { source: "cond", target: "no-1", sourceHandle: "false" },
  ];
  const split = splitConditionEdges(edges, "cond");
  assert.equal(split.legacy, false);
  assert.deepEqual(split.onTrue, ["si-1", "si-2"]);
  assert.deepEqual(split.onFalse, ["no-1"]);

  const verdadera = conditionTargets(edges, "cond", true);
  assert.deepEqual(verdadera.active, ["si-1", "si-2"]);
  assert.deepEqual(verdadera.inactive, ["no-1"]);

  const falsa = conditionTargets(edges, "cond", false);
  assert.deepEqual(falsa.active, ["no-1"]);
  assert.deepEqual(falsa.inactive, ["si-1", "si-2"]);
});

test("en un Condition con salidas, una arista sin handle cuenta como verdadera", () => {
  const edges = [
    { source: "cond", target: "viejo" },
    { source: "cond", target: "nuevo-no", sourceHandle: "false" },
  ];
  assert.equal(splitConditionEdges(edges, "cond").legacy, false);
  assert.deepEqual(splitConditionEdges(edges, "cond").onTrue, ["viejo"]);
  assert.deepEqual(conditionTargets(edges, "cond", false).active, ["nuevo-no"]);
});

test("un handle desconocido no se pierde: cuenta como verdadero", () => {
  assert.equal(edgeConditionBranch({ sourceHandle: "false" }), "false");
  assert.equal(edgeConditionBranch({ sourceHandle: "true" }), "true");
  assert.equal(edgeConditionBranch({ sourceHandle: null }), "true");
  assert.equal(edgeConditionBranch({}), "true");
  assert.equal(edgeConditionBranch({ sourceHandle: "otro" }), "true");
});

test("el mismo destino por las dos salidas corre una sola vez", () => {
  const edges = [
    { source: "cond", target: "x", sourceHandle: "true" },
    { source: "cond", target: "x", sourceHandle: "true" },
  ];
  assert.deepEqual(splitConditionEdges(edges, "cond").onTrue, ["x"]);
});

test("las aristas de otros nodos no se mezclan", () => {
  const edges = [
    { source: "cond", target: "a", sourceHandle: "true" },
    { source: "otro", target: "b", sourceHandle: "false" },
  ];
  const split = splitConditionEdges(edges, "cond");
  assert.deepEqual(split.onTrue, ["a"]);
  assert.deepEqual(split.onFalse, []);
  assert.equal(split.legacy, false);
});
