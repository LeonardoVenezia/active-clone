// Tope global de iteraciones por corrida: lo que hace que un Loop anidado no
// pueda multiplicar ítems sin límite. Ver lib/loop-budget.ts.

import assert from "node:assert/strict";
import test from "node:test";

import {
  createLoopBudget,
  MAX_LOOP_DEPTH,
  MAX_STEP_EXECUTIONS_PER_RUN,
} from "../../lib/loop-budget.ts";
import { DEFAULT_MAX_LOOP_DEPTH } from "../../lib/loop-steps.ts";

test("descuenta hasta el tope y después corta", () => {
  const budget = createLoopBudget(3);
  assert.equal(budget.spend(), true);
  assert.equal(budget.spend(), true);
  assert.equal(budget.spend(), true);
  assert.equal(budget.used, 3);
  assert.equal(budget.exhausted, false);
  assert.equal(budget.spend(), false);
  assert.equal(budget.exhausted, true);
  assert.equal(budget.used, 3);
});

test("una vez cortado no vuelve a descontar ni se recupera", () => {
  const budget = createLoopBudget(1);
  assert.equal(budget.spend(), true);
  assert.equal(budget.spend(), false);
  assert.equal(budget.spend(), false);
  assert.equal(budget.used, 1);
});

test("el motivo nombra el Loop, el tope y lo que se hizo", () => {
  const budget = createLoopBudget(2);
  budget.spend();
  budget.spend();
  const msg = budget.message("Loop Pedidos");
  assert.match(msg, /Loop Pedidos/);
  assert.match(msg, /tope de 2 ejecuciones de paso/);
  assert.match(msg, /2 hechas/);
});

test("el tope por defecto es el doble del peor caso legal de hoy (50 ítems x 3 pasos)", () => {
  assert.equal(MAX_STEP_EXECUTIONS_PER_RUN, 300);
  assert.ok(MAX_STEP_EXECUTIONS_PER_RUN >= 50 * 3 * 2);
});

test("la profundidad de anidado es acotada", () => {
  assert.equal(MAX_LOOP_DEPTH, 3);
});

test("el editor y el motor usan el mismo tope de anidado", () => {
  assert.equal(DEFAULT_MAX_LOOP_DEPTH, MAX_LOOP_DEPTH);
});
