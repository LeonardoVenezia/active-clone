import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerToText,
  parseForm,
  parseForms,
  parseSubmission,
  parseSubmissions,
} from "../../plugins/jotform/api";

test("las respuestas se vuelven texto segun su forma", () => {
  assert.equal(answerToText("Ana"), "Ana");
  assert.equal(answerToText(19_900), "19900");
  assert.equal(answerToText(true), "true");
  assert.equal(answerToText(["a", "b"]), "a, b");
  assert.equal(answerToText({ first: "Ana", last: "Perez" }), "");
  assert.equal(answerToText({ answer: "Rosario" }), "Rosario");
  assert.equal(answerToText(null), "");
});

test("el envio se aplana con la etiqueta de cada pregunta", () => {
  const submission = parseSubmission({
    id: "s1",
    form_id: "240123",
    created_at: "2026-12-27 10:00:00",
    answers: {
      "3": { text: "Nombre", answer: "Ana" },
      "4": { text: "Total", answer: 19_900 },
      "5": { text: "Sin respuesta", answer: "" },
    },
  });
  assert.equal(submission.id, "s1");
  assert.deepEqual(submission.answers, { Nombre: "Ana", Total: "19900" });
});

test("un envio invalido devuelve campos vacios", () => {
  for (const payload of [null, undefined, "texto", {}, []]) {
    const submission = parseSubmission(payload);
    assert.equal(submission.id, "");
    assert.deepEqual(submission.answers, {});
  }
  assert.deepEqual(parseSubmissions(null), []);
});

test("el formulario se normaliza", () => {
  assert.deepEqual(
    parseForm({
      id: "240123",
      title: "Pedidos",
      status: "ENABLED",
      count: "3",
    }),
    {
      id: "240123",
      title: "Pedidos",
      status: "ENABLED",
      count: 3,
    }
  );
  assert.deepEqual(parseForm(null), {
    id: "",
    title: "",
    status: "",
    count: 0,
  });
  assert.deepEqual(parseForms("nada"), []);
});
