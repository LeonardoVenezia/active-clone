import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTask, parseTasks } from "../../plugins/clickup/api";

test("la tarea se normaliza", () => {
  const task = parseTask({
    id: "t1",
    name: "Preparar pedido",
    status: { status: "to do" },
    url: "https://app.clickup.com/t/t1",
    due_date: "1798761600000",
    assignees: [{ username: "leo" }],
  });
  assert.equal(task.status, "to do");
  assert.deepEqual(task.assignees, ["leo"]);
  assert.equal(task.dueDate, "1798761600000");
});

test("una tarea invalida devuelve campos vacios", () => {
  for (const payload of [null, undefined, "texto", [], {}]) {
    const task = parseTask(payload);
    assert.equal(task.id, "");
    assert.equal(task.status, "");
    assert.deepEqual(task.assignees, []);
  }
  assert.equal(parseTask({ due_date: null }).dueDate, "");
});

test("la lista de tareas tolera payloads raros", () => {
  assert.equal(parseTasks({ tasks: [{ id: "a" }] }).length, 1);
  assert.deepEqual(parseTasks(null), []);
  assert.deepEqual(parseTasks({ tasks: "nada" }), []);
});
