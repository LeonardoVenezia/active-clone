// Modelo del editor de pasos internos: agregar, borrar, mover, duplicar, alias y
// avisos por paso. Lo que hace que un Loop cerrado no esconda un paso incompleto.

import assert from "node:assert/strict";
import test from "node:test";

import {
  addStep,
  canNestLoop,
  DEFAULT_MAX_LOOP_DEPTH,
  duplicateStep,
  loopWarnings,
  makeStepId,
  moveStep,
  readLoopSteps,
  removeStep,
  setAlias,
  stepWarnings,
  writeLoopSteps,
} from "../../lib/loop-steps.ts";

const loopConfig = (steps: unknown[] = []) => ({
  actionType: "Loop",
  source: "{{@f:Lista.result}}",
  steps,
});

test("lee los pasos de la config y descarta lo que no tiene forma de paso", () => {
  const steps = readLoopSteps(
    loopConfig([
      { id: "a", actionType: "Condition", config: { condition: "1 === 1" } },
      null,
      3,
    ])
  );
  assert.equal(steps.length, 3);
  assert.equal(steps[0].id, "a");
  assert.equal(steps[0].actionType, "Condition");
  assert.equal(steps[1].actionType, "");
  assert.equal(readLoopSteps(undefined).length, 0);
});

test("agregar un paso no toca la config original y crea un id único", () => {
  const before = loopConfig([]);
  const { config, step } = addStep(before, "tiendanube/search-orders");
  assert.equal(step.id, "tiendanube-search-orders");
  assert.equal((before.steps as unknown[]).length, 0);
  assert.equal(readLoopSteps(config).length, 1);
  const again = addStep(config, "tiendanube/search-orders");
  assert.equal(again.step.id, "tiendanube-search-orders-2");
  assert.equal(readLoopSteps(again.config).length, 2);
});

test("los ids no se repiten aunque el nombre base ya exista", () => {
  const steps = [{ id: "loop", actionType: "Loop", config: {} }];
  assert.equal(makeStepId("Loop", steps), "loop-2");
});

test("el último paso de un Loop no se borra, y el motivo se explica", () => {
  const uno = writeLoopSteps(loopConfig([]), [
    { id: "a", actionType: "Condition", config: {} },
  ]);
  const negado = removeStep(uno, "a");
  assert.equal(negado.removed, false);
  assert.match(String(negado.reason), /al menos un paso/);
  assert.equal(readLoopSteps(negado.config).length, 1);

  const dos = writeLoopSteps(loopConfig([]), [
    { id: "a", actionType: "Condition", config: {} },
    { id: "b", actionType: "Condition", config: {} },
  ]);
  const ok = removeStep(dos, "a");
  assert.equal(ok.removed, true);
  assert.deepEqual(
    readLoopSteps(ok.config).map((s) => s.id),
    ["b"]
  );
});

test("mover respeta los extremos", () => {
  const cfg = writeLoopSteps(loopConfig([]), [
    { id: "a", actionType: "Condition", config: {} },
    { id: "b", actionType: "Condition", config: {} },
    { id: "c", actionType: "Condition", config: {} },
  ]);
  const sube = moveStep(cfg, "c", "up");
  assert.deepEqual(
    readLoopSteps(sube.config).map((s) => s.id),
    ["a", "c", "b"]
  );
  const tope = moveStep(cfg, "a", "up");
  assert.equal(tope.moved, false);
  const piso = moveStep(cfg, "c", "down");
  assert.equal(piso.moved, false);
  assert.equal(moveStep(cfg, "noexiste", "up").moved, false);
});

test("duplicar copia la config en profundidad y no comparte referencias", () => {
  const cfg = writeLoopSteps(loopConfig([]), [
    {
      id: "a",
      actionType: "HTTP Request",
      config: { url: "https://x.test", nested: { k: 1 } },
    },
  ]);
  const { config, step } = duplicateStep(cfg, "a");
  const steps = readLoopSteps(config);
  assert.equal(steps.length, 2);
  assert.equal(step?.id, "a-2");
  (steps[1].config.nested as { k: number }).k = 9;
  assert.equal((steps[0].config.nested as { k: number }).k, 1);
});

test("el alias se guarda y se borra, sin dejar claves vacías", () => {
  const con = setAlias(loopConfig([]), "  pedido ");
  assert.equal(con.as, "pedido");
  const sin = setAlias(con, "   ");
  assert.equal("as" in sin, false);
});

test("avisos: cuenta los pasos incompletos, también los de un Loop de adentro", () => {
  const cfg = loopConfig([
    { id: "a", actionType: "Condition", config: { condition: "1 === 1" } },
    {
      id: "b",
      actionType: "Loop",
      config: { steps: [{ id: "c", actionType: "Fórmula", config: {} }] },
    },
  ]);
  const { count, items } = loopWarnings(cfg);
  const mensajes = items.map((i) => i.message).join(" | ");
  assert.match(mensajes, /Falta decir sobre qué lista se repite/);
  assert.match(mensajes, /Falta el nombre del ítem/);
  assert.match(mensajes, /Falta la fórmula/);
  assert.equal(count, items.length);
  assert.equal(count, 3);
});

test("avisos: un Loop completo no tiene ninguno", () => {
  const cfg = loopConfig([
    { id: "a", actionType: "tiendanube/search-orders", config: { limit: 10 } },
    {
      id: "b",
      actionType: "Condition",
      config: { condition: "{{@a:Buscar.count}} > 0" },
    },
  ]);
  assert.equal(loopWarnings(cfg).count, 0);
});

test("avisos: el anidado pasado de profundidad se marca", () => {
  const profundo = {
    id: "n1",
    actionType: "Loop",
    config: {
      as: "a",
      source: "{{@item:Item.x}}",
      steps: [
        {
          id: "n2",
          actionType: "Loop",
          config: {
            as: "b",
            source: "{{@item:Item.x}}",
            steps: [
              {
                id: "n3",
                actionType: "Loop",
                config: {
                  as: "c",
                  source: "{{@item:Item.x}}",
                  steps: [
                    {
                      id: "n4",
                      actionType: "Loop",
                      config: {
                        as: "d",
                        source: "{{@item:Item.x}}",
                        steps: [
                          {
                            id: "x",
                            actionType: "HTTP Request",
                            config: { url: "https://x.test" },
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  };
  const mensajes = loopWarnings(loopConfig([profundo]))
    .items.map((i) => i.message)
    .join(" | ");
  assert.match(
    mensajes,
    new RegExp(`No se puede anidar más de ${DEFAULT_MAX_LOOP_DEPTH} Loops`)
  );
});

test("canNestLoop dice si todavía entra un Loop adentro", () => {
  assert.equal(canNestLoop(loopConfig([])), true);
  const dosNiveles = loopConfig([
    {
      id: "n1",
      actionType: "Loop",
      config: {
        as: "a",
        source: "{{@item:Item.x}}",
        steps: [
          {
            id: "n2",
            actionType: "Loop",
            config: { as: "b", source: "{{@item:Item.x}}", steps: [] },
          },
        ],
      },
    },
  ]);
  assert.equal(canNestLoop(dosNiveles), false);
});

test("los avisos de un paso son los suyos y cuentan los de adentro", () => {
  const cfg = loopConfig([
    { id: "a", actionType: "Condition", config: {} },
    {
      id: "b",
      actionType: "Loop",
      config: {
        source: "{{@item:Item.x}}",
        steps: [{ id: "c", actionType: "Fórmula", config: {} }],
      },
    },
  ]);
  const a = stepWarnings(cfg, "a");
  assert.deepEqual(a.messages, ["Falta la condición."]);
  assert.equal(a.nested, 0);

  const b = stepWarnings(cfg, "b");
  assert.deepEqual(b.messages, []);
  assert.equal(b.nested, 1);

  assert.deepEqual(stepWarnings(cfg, "noexiste"), { messages: [], nested: 0 });
});
