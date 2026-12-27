import assert from "node:assert/strict";
import test from "node:test";

import {
  buildResumePlan,
  isLoopInnerStep,
  nodosAlcanzablesDesde,
  topLevelNodeId,
} from "../../lib/reliability/resume-plan";

const t = (seconds: number) => new Date(Date.UTC(2026, 11, 26, 12, 0, seconds));

test("arranca en el paso que falló y reutiliza lo anterior", () => {
  const plan = buildResumePlan({
    logs: [
      {
        nodeId: "trigger",
        nodeName: "Cuando llega un mail",
        status: "success",
        output: { from: "a@b.com" },
        startedAt: t(0),
      },
      {
        nodeId: "buscar",
        nodeName: "Buscar pedido",
        status: "success",
        output: { id: 7 },
        startedAt: t(1),
      },
      {
        nodeId: "crear",
        nodeName: "Crear pedido",
        status: "error",
        output: null,
        startedAt: t(2),
      },
      {
        nodeId: "avisar",
        nodeName: "Avisar",
        status: "pending",
        output: null,
        startedAt: t(3),
      },
    ],
  });
  assert.equal(plan.ok, true);
  if (!plan.ok) {
    return;
  }
  assert.equal(plan.fromNodeId, "crear");
  assert.equal(plan.repeatsLoopItems, false);
  assert.deepEqual(Object.keys(plan.priorOutputs).sort(), [
    "buscar",
    "trigger",
  ]);
  assert.deepEqual(plan.priorOutputs.buscar.data, { id: 7 });
});

test("no reutiliza pasos posteriores a la falla", () => {
  const plan = buildResumePlan({
    logs: [
      {
        nodeId: "a",
        nodeName: "A",
        status: "success",
        output: 1,
        startedAt: t(0),
      },
      {
        nodeId: "b",
        nodeName: "B",
        status: "error",
        output: null,
        startedAt: t(1),
      },
      {
        nodeId: "c",
        nodeName: "C",
        status: "success",
        output: 3,
        startedAt: t(2),
      },
    ],
  });
  assert.equal(plan.ok, true);
  if (!plan.ok) {
    return;
  }
  assert.deepEqual(Object.keys(plan.priorOutputs), ["a"]);
});

test("una falla dentro de un Loop se reintenta desde el Loop, avisando que repite ítems", () => {
  const plan = buildResumePlan({
    logs: [
      {
        nodeId: "traer",
        nodeName: "Traer pedidos",
        status: "success",
        output: [1, 2, 3],
        startedAt: t(0),
      },
      {
        nodeId: "loop",
        nodeName: "Recorrer pedidos",
        status: "running",
        output: null,
        startedAt: t(1),
      },
      {
        nodeId: "loop#1.crear",
        nodeName: "Recorrer pedidos item 1 - Crear",
        status: "success",
        output: { ok: 1 },
        startedAt: t(2),
      },
      {
        nodeId: "loop#2.crear",
        nodeName: "Recorrer pedidos item 2 - Crear",
        status: "error",
        output: null,
        startedAt: t(3),
      },
    ],
  });
  assert.equal(plan.ok, true);
  if (!plan.ok) {
    return;
  }
  assert.equal(plan.fromNodeId, "loop");
  assert.equal(plan.repeatsLoopItems, true);
  assert.equal(plan.processedLoopItems, 1);
  assert.deepEqual(Object.keys(plan.priorOutputs), ["traer"]);
});

test("sin fallas no hay nada que reintentar", () => {
  const plan = buildResumePlan({
    logs: [
      {
        nodeId: "a",
        nodeName: "A",
        status: "success",
        output: 1,
        startedAt: t(0),
      },
    ],
  });
  assert.equal(plan.ok, false);
});

test("una corrida sin pasos no se puede reanudar", () => {
  const plan = buildResumePlan({ logs: [] });
  assert.equal(plan.ok, false);
  if (plan.ok) {
    return;
  }
  assert.match(plan.reason, /no tiene pasos registrados/i);
});

test("un paso indicado que no falló se rechaza", () => {
  const plan = buildResumePlan({
    fromNodeId: "a",
    logs: [
      {
        nodeId: "a",
        nodeName: "A",
        status: "success",
        output: 1,
        startedAt: t(0),
      },
      {
        nodeId: "b",
        nodeName: "B",
        status: "error",
        output: null,
        startedAt: t(1),
      },
    ],
  });
  assert.equal(plan.ok, false);
  if (plan.ok) {
    return;
  }
  assert.match(plan.reason, /no falló/i);
});

test("helpers de nodo", () => {
  assert.equal(topLevelNodeId("loop#2.crear"), "loop");
  assert.equal(topLevelNodeId("crear"), "crear");
  assert.equal(isLoopInnerStep("loop#2.crear"), true);
  assert.equal(isLoopInnerStep("crear"), false);
});

test("el recorrido desde un nodo incluye lo que sale de él", () => {
  const edges = [
    { source: "a", target: "b" },
    { source: "b", target: "c" },
    { source: "d", target: "c" },
  ];
  const desdeB = nodosAlcanzablesDesde(edges, "b");
  assert.deepEqual([...desdeB].sort(), ["b", "c"]);
  const desdeA = nodosAlcanzablesDesde(edges, "a");
  assert.deepEqual([...desdeA].sort(), ["a", "b", "c"]);
});

test("el recorrido no se cuelga con un ciclo", () => {
  const edges = [
    { source: "a", target: "b" },
    { source: "b", target: "a" },
  ];
  const alcanzables = nodosAlcanzablesDesde(edges, "a");
  assert.deepEqual([...alcanzables].sort(), ["a", "b"]);
});
