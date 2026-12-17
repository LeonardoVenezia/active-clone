// Un workflow recién creado puede estar vacío; lo que no puede es ejecutarse
// sin disparador. Estas pruebas fijan las dos mitades de esa regla.

import assert from "node:assert/strict";
import test from "node:test";
import { validateFlow } from "../../lib/flow-validator";
import { hasTriggerNode, NO_TRIGGER_ERROR } from "../../lib/workflow-trigger";

const triggerNode = {
  id: "trigger-1",
  type: "trigger",
  position: { x: 0, y: 0 },
  data: { type: "trigger", label: "Inicio", config: { triggerType: "Manual" } },
};

const actionNode = {
  id: "action-1",
  type: "action",
  position: { x: 200, y: 0 },
  data: { type: "action", label: "Paso", config: { actionType: "Fórmula" } },
};

test("hasTriggerNode reconoce un disparador y descarta lo que no lo es", () => {
  assert.equal(hasTriggerNode([triggerNode]), true);
  assert.equal(hasTriggerNode([actionNode]), false);
  assert.equal(hasTriggerNode([]), false);
  assert.equal(hasTriggerNode(null), false);
  assert.equal(hasTriggerNode(undefined), false);
});

test("la negativa a ejecutar sin disparador explica qué hacer", () => {
  assert.match(NO_TRIGGER_ERROR, /no tiene disparador/);
  assert.match(NO_TRIGGER_ERROR, /No se ejecutó nada/);
});

test("un workflow vacío es válido", () => {
  const errors = validateFlow([], []);
  assert.deepEqual(
    errors.filter((e) => e.includes("no trigger node")),
    []
  );
});

test("un workflow con pasos y sin disparador sigue siendo inválido", () => {
  const errors = validateFlow(
    [actionNode] as never,
    []
  );
  assert.ok(
    errors.some((e) => e.includes("no trigger node")),
    `esperaba el error de disparador, llegaron: ${errors.join(" | ")}`
  );
});

test("con disparador no aparece el error", () => {
  const errors = validateFlow([triggerNode, actionNode] as never, [
    { id: "e1", source: "trigger-1", target: "action-1" },
  ] as never);
  assert.deepEqual(
    errors.filter((e) => e.includes("no trigger node")),
    []
  );
});
