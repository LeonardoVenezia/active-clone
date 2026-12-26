// Loops hermanos sobre la misma lista: la regla estructural que sale de las
// corridas del pedido de reclamos (3 de 3 armaron Loops hermanos).

import assert from "node:assert/strict";
import test from "node:test";

import {
  siblingLoopError,
  siblingLoopGroups,
} from "../../lib/agent/loop-shape.ts";

const loop = (id: string, label: string, source: string) => ({
  id,
  data: {
    label,
    type: "action",
    config: { actionType: "Loop", source, steps: [] },
  },
});

test("dos Loops sobre la misma lista son un error de estructura", () => {
  const err = siblingLoopError([
    loop("a", "Loop Pedidos", "{{@separar:Separar Pedidos.result}}"),
    loop("b", "Loop No Encontrado", "{{@separar:Separar Pedidos.result}}"),
  ]);
  assert.ok(err);
  assert.match(String(err), /^grafo:/);
  assert.match(String(err), /UN solo Loop/);
  assert.match(String(err), /Loop Pedidos, Loop No Encontrado/);
});

test("la comparación no distingue mayúsculas ni espacios", () => {
  const err = siblingLoopError([
    loop("a", "Uno", " {{@X:Lista.result}} "),
    loop("b", "Dos", "{{@x:lista.result}}"),
  ]);
  assert.ok(err);
});

test("Loops sobre listas distintas no son error", () => {
  const err = siblingLoopError([
    loop("a", "Reembolso", "{{@preparar:Preparar.result.reembolso}}"),
    loop("b", "Seguimiento", "{{@preparar:Preparar.result.seguimiento}}"),
    loop("c", "Planilla", "{{@preparar:Preparar.result.filas}}"),
  ]);
  assert.equal(err, null);
});

test("un solo Loop no es error", () => {
  assert.equal(
    siblingLoopError([loop("a", "Por cada pedido", "{{@lista:Lista.result}}")]),
    null
  );
});

test("los pasos que no son Loop no cuentan", () => {
  const err = siblingLoopError([
    loop("a", "Uno", "{{@lista:Lista.result}}"),
    {
      id: "b",
      data: {
        label: "Mail",
        type: "action",
        config: { actionType: "gmail/send" },
      },
    },
  ]);
  assert.equal(err, null);
});

test("los grupos se informan con sus etiquetas", () => {
  const groups = siblingLoopGroups([
    loop("a", "Uno", "{{@lista:Lista.result}}"),
    loop("b", "Dos", "{{@lista:Lista.result}}"),
    loop("c", "Tres", "{{@otra:Otra.result}}"),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].labels, ["Uno", "Dos"]);
});
