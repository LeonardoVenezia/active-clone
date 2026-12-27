import assert from "node:assert/strict";
import test from "node:test";
import {
  APPROVAL_SWEEP_MS,
  approvalExpired,
  approvalMessage,
  classifyApprovalAnswer,
} from "../../lib/agent/build-approval.ts";

test("el sí retoma el armado", () => {
  for (const t of [
    "dale",
    "sí, dale",
    "SI DALE",
    "ok",
    "listo",
    "de una",
    "dale, armalo",
  ]) {
    assert.equal(classifyApprovalAnswer(t), "approve", t);
  }
});

test("cambiar algo no arma: vuelve al esqueleto", () => {
  for (const t of [
    "cambiá el canal a #general",
    "sacá el paso de Slack",
    "mejor hacelo con dos pasos",
  ]) {
    assert.equal(classifyApprovalAnswer(t), "change", t);
  }
});

test("armalo directo salta la pregunta", () => {
  assert.equal(classifyApprovalAnswer("armalo directo"), "direct");
});

test("un pedido nuevo gana y el silencio nunca es aprobación", () => {
  for (const t of ["quiero que avises por mail", "no", "esperá", ""]) {
    assert.equal(classifyApprovalAnswer(t), "new", t);
  }
});

test("a los 30 minutos se cierra la fila", () => {
  const start = Date.parse("2026-12-27T10:00:00-03:00");
  assert.equal(approvalExpired(start, start + APPROVAL_SWEEP_MS - 1), false);
  assert.equal(approvalExpired(start, start + APPROVAL_SWEEP_MS + 1), true);
});

test("el mensaje muestra la forma y las tres salidas", () => {
  const m = approvalMessage("Cuando llega un mail, guardo el asunto.");
  assert.match(m, /Cuando llega un mail, guardo el asunto\./);
  assert.match(m, /sí, dale/);
  assert.match(m, /cambiá algo/);
  assert.match(m, /armalo directo/);
});
