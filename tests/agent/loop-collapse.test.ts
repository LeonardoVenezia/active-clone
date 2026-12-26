// Colapso determinista de Loops hermanos: después de la última ronda, si el
// patrón sigue, la app lo arregla. Mide 0 de 3 con la regla sola.

import assert from "node:assert/strict";
import test from "node:test";

import { collapseSiblingLoops } from "../../lib/agent/loop-collapse.ts";

type N = {
  id: string;
  type?: string;
  data?: { label?: string; type?: string; config?: Record<string, unknown> };
};

const loop = (
  id: string,
  label: string,
  source: string,
  steps: unknown[] = []
): N => ({
  id,
  data: {
    label,
    type: "action",
    config: { actionType: "Loop", source, steps },
  },
});
const step = (
  id: string,
  label: string,
  config: Record<string, unknown>
): N => ({
  id,
  data: { label, type: "action", config },
});

test("dos Loops sobre la misma lista se juntan en uno, con los pasos adentro", () => {
  const nodes = [
    step("lista", "Lista", { actionType: "sheets/read" }),
    loop("a", "Loop Pedidos", "{{@lista:Lista.result}}", [
      {
        actionType: "gmail/send",
        params: { to: "{{@a:Loop Pedidos.item.mail}}" },
      },
    ]),
    loop("b", "Loop No Encontrado", "{{@lista:Lista.result}}", [
      {
        actionType: "slack/post",
        params: { text: "{{@b:Loop No Encontrado.item.id}}" },
      },
    ]),
  ];
  const r = collapseSiblingLoops(nodes, []);
  assert.equal(r.kind, "collapsed");
  if (r.kind !== "collapsed") {
    return;
  }
  assert.equal(r.nodes.length, 2);
  assert.equal(r.removed.length, 1);
  const survivor = r.nodes.find((n) => n.id === "a");
  const steps = (survivor?.data?.config?.steps ?? []) as Array<{
    params?: Record<string, string>;
  }>;
  assert.equal(steps.length, 2);
  assert.equal(steps[1]?.params?.text, "{{@a:Loop Pedidos.item.id}}");
});

test("los Loops que leen @loop.items se juntan en el Loop de arriba", () => {
  const nodes = [
    step("aplanar", "Aplanar", { actionType: "Formula" }),
    loop("pedidos", "Por cada pedido", "{{@aplanar:Aplanar.result}}", [
      { actionType: "gmail/send" },
    ]),
    loop(
      "r1",
      "Responder no encontrados",
      "{{@pedidos:Por cada pedido.items}}",
      [
        {
          actionType: "gmail/send",
          params: { to: "{{@r1:Responder no encontrados.item.mail}}" },
        },
      ]
    ),
    loop("r2", "Avisar por Slack", "{{@pedidos:Por cada pedido.items}}", [
      { actionType: "slack/post" },
    ]),
  ];
  const r = collapseSiblingLoops(nodes, []);
  assert.equal(r.kind, "collapsed");
  if (r.kind !== "collapsed") {
    return;
  }
  assert.equal(r.survivor, "pedidos");
  assert.equal(r.nodes.length, 2);
  const survivor = r.nodes.find((n) => n.id === "pedidos");
  const steps = (survivor?.data?.config?.steps ?? []) as Array<{
    params?: Record<string, string>;
  }>;
  assert.equal(steps.length, 3);
  assert.equal(steps[1]?.params?.to, "{{@pedidos:Por cada pedido.item.mail}}");
});

test("si un paso lee la salida entera del Loop que se borra, no colapsa", () => {
  const nodes = [
    step("lista", "Lista", { actionType: "sheets/read" }),
    loop("a", "Loop Uno", "{{@lista:Lista.result}}", [
      { actionType: "gmail/send" },
    ]),
    loop("b", "Loop Dos", "{{@lista:Lista.result}}", [
      {
        actionType: "sheets/append",
        params: { rows: "{{@b:Loop Dos.result}}" },
      },
    ]),
  ];
  const r = collapseSiblingLoops(nodes, []);
  assert.equal(r.kind, "refused");
});

test("si otro paso lee la salida del Loop que se borra, no colapsa", () => {
  const nodes = [
    step("lista", "Lista", { actionType: "sheets/read" }),
    loop("a", "Loop Uno", "{{@lista:Lista.result}}", [
      { actionType: "gmail/send" },
    ]),
    loop("b", "Loop Dos", "{{@lista:Lista.result}}", [
      { actionType: "slack/post" },
    ]),
    step("resumen", "Resumen", {
      actionType: "slack/post",
      params: { text: "{{@b:Loop Dos.item.id}}" },
    }),
  ];
  const r = collapseSiblingLoops(nodes, []);
  assert.equal(r.kind, "refused");
  if (r.kind !== "refused") {
    return;
  }
  assert.match(r.reason, /otro paso lee/);
});

test("las aristas del Loop borrado se re-cablean al que queda", () => {
  const nodes = [
    step("disparo", "Disparo", { actionType: "gmail/new" }),
    loop("a", "Loop Uno", "{{@lista:Lista.result}}", [
      { actionType: "gmail/send" },
    ]),
    loop("b", "Loop Dos", "{{@lista:Lista.result}}", [
      { actionType: "slack/post" },
    ]),
    step("fin", "Fin", { actionType: "slack/post" }),
  ];
  const edges = [
    { source: "disparo", target: "a" },
    { source: "disparo", target: "b" },
    { source: "b", target: "fin" },
  ];
  const r = collapseSiblingLoops(nodes, edges);
  assert.equal(r.kind, "collapsed");
  if (r.kind !== "collapsed") {
    return;
  }
  const keys = r.edges.map((e) => `${e.source}->${e.target}`);
  assert.ok(!keys.some((k) => k.includes("b")));
  assert.ok(keys.includes("disparo->fin"));
});

test("listas distintas no se tocan", () => {
  const nodes = [
    loop("a", "Reembolso", "{{@p:Preparar.result.reembolso}}", []),
    loop("b", "Seguimiento", "{{@p:Preparar.result.seguimiento}}", []),
  ];
  assert.equal(collapseSiblingLoops(nodes, []).kind, "none");
});

test("un solo Loop no se toca", () => {
  const nodes = [loop("a", "Por cada pedido", "{{@l:Lista.result}}", [])];
  assert.equal(collapseSiblingLoops(nodes, []).kind, "none");
});
