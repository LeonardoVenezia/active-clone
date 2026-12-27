// Los dos idiomas del Condition conviven: el viejo (aristas sin handle, dos
// Conditions separadas) tiene que seguir validando, y el nuevo (dos salidas en
// el mismo nodo) se acepta como forma preferida. Ver lib/flow-validator.ts.

import assert from "node:assert/strict";
import test from "node:test";

import {
  emptyResultGuardError,
  type FlowEdge,
  type FlowNode,
  validateFlow,
} from "../../lib/flow-validator.ts";

const nodo = (
  id: string,
  actionType: string,
  config: Record<string, unknown> = {}
): FlowNode => ({ id, data: { label: id, config: { actionType, ...config } } });

const OUTPUTS = { "Search Orders": ["orders", "count"] };
const COUNT = "{{@s:Search Orders.count}}";

/** Trigger + búsqueda + Loop opcional + aprobación: el patrón que exige aviso de "no encontré nada". */
function base(): { nodes: FlowNode[]; edges: FlowEdge[] } {
  return {
    nodes: [
      nodo("t", "Manual"),
      nodo("s", "Search Orders"),
      nodo("guard", "Condition", { condition: `${COUNT} > 0` }),
      nodo("l", "Loop", {
        source: "{{@s:Search Orders.orders}}",
        maxItems: 1,
        steps: [],
      }),
      nodo("a", "Approval", { message: "Revisá" }),
      nodo("n", "Approval", { message: "No se encontró nada" }),
    ],
    edges: [
      { source: "t", target: "s" },
      { source: "s", target: "guard" },
      { source: "guard", target: "l" },
      { source: "guard", target: "a" },
    ],
  };
}

test("idioma viejo: una segunda Condition con el aviso sigue validando", () => {
  const { nodes, edges } = base();
  nodes.push(nodo("none", "Condition", { condition: `${COUNT} === 0` }));
  edges.push({ source: "s", target: "none" }, { source: "none", target: "n" });
  assert.equal(emptyResultGuardError(nodes, edges, OUTPUTS), null);
});

test("idioma nuevo: la rama falsa del guard cumple el aviso", () => {
  const { nodes, edges } = base();
  edges.push({ source: "guard", target: "n", sourceHandle: "false" });
  assert.equal(emptyResultGuardError(nodes, edges, OUTPUTS), null);
});

test("sin ninguna de las dos formas, el validador pide el aviso", () => {
  const { nodes, edges } = base();
  const error = emptyResultGuardError(nodes, edges, OUTPUTS);
  assert.ok(error && /nothing was found/.test(error));
});

test("con dos salidas, las ramas pueden volver a juntarse; con el idioma viejo no", () => {
  const comun = () => ({
    nodes: [
      nodo("t", "Manual"),
      nodo("c", "Condition", { condition: `${COUNT} > 0` }),
      nodo("x", "Approval", { message: "x" }),
      nodo("y", "Approval", { message: "y" }),
    ],
    edges: [
      { source: "t", target: "c" },
      { source: "c", target: "x" },
      { source: "x", target: "y" },
    ] as FlowEdge[],
  });

  const viejo = comun();
  viejo.edges.push({ source: "c", target: "y" });
  const errorViejo = validateFlow(viejo.nodes, viejo.edges).join(" | ");
  assert.match(errorViejo, /connects to both/);

  const nuevo = comun();
  nuevo.edges.push({ source: "c", target: "y", sourceHandle: "false" });
  const errorNuevo = validateFlow(nuevo.nodes, nuevo.edges).join(" | ");
  assert.doesNotMatch(errorNuevo, /connects to both/);
});
