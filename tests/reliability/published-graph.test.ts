import assert from "node:assert/strict";
import test from "node:test";

import {
  graphForRun,
  hasUnpublishedChanges,
  nextVersion,
  publishProblems,
  runVersionNotice,
  stableStringify,
} from "../../lib/workflows/published-graph";

const draft = { nodes: [{ id: "a", data: { type: "trigger" } }], edges: [] };

test("un flujo sin versión publicada corre su borrador, como hoy", () => {
  const graph = graphForRun({ ...draft, publishedVersionId: null }, null);
  assert.equal(graph.source, "draft");
  assert.equal(graph.versionId, null);
  assert.equal(graph.nodes, draft.nodes);
});

test("un flujo publicado corre la versión publicada, no el borrador", () => {
  const published = {
    id: "v2",
    version: 2,
    nodes: [{ id: "viejo" }],
    edges: [],
  };
  const graph = graphForRun(
    {
      nodes: [{ id: "nuevo" }],
      edges: [],
      publishedVersionId: "v2",
    },
    published
  );
  assert.equal(graph.source, "published");
  assert.equal(graph.version, 2);
  assert.deepEqual(graph.nodes, [{ id: "viejo" }]);
});

test("si la versión publicada no aparece, no se cae: corre el borrador", () => {
  const graph = graphForRun({ ...draft, publishedVersionId: "v9" }, null);
  assert.equal(graph.source, "draft");
});

test("la próxima versión sigue a la más alta", () => {
  assert.equal(nextVersion([]), 1);
  assert.equal(nextVersion([1, 2, 3]), 4);
  assert.equal(nextVersion([3, 1]), 4);
  assert.equal(nextVersion([null, undefined]), 1);
});

test("el orden de las claves no cuenta como cambio", () => {
  const a = {
    nodes: [{ id: "x", data: { label: "Uno", type: "action" } }],
    edges: [],
  };
  const b = {
    nodes: [{ data: { type: "action", label: "Uno" }, id: "x" }],
    edges: [],
  };
  assert.equal(stableStringify(a.nodes), stableStringify(b.nodes));
  assert.equal(hasUnpublishedChanges(a, { id: "v1", version: 1, ...b }), false);
});

test("un cambio real en el borrador sí se detecta", () => {
  const published = { id: "v1", version: 1, ...draft };
  assert.equal(hasUnpublishedChanges(draft, published), false);
  assert.equal(
    hasUnpublishedChanges(
      {
        nodes: [{ id: "a", data: { type: "trigger", config: { x: 1 } } }],
        edges: [],
      },
      published
    ),
    true
  );
  assert.equal(hasUnpublishedChanges(draft, null), true);
});

test("no se publica un flujo sin disparador o sin pasos", () => {
  assert.equal(
    publishProblems([
      { data: { type: "trigger" } },
      { data: { type: "action" } },
    ]).length,
    0
  );
  assert.match(
    publishProblems([{ data: { type: "action" } }]).join(" "),
    /disparador/
  );
  assert.match(
    publishProblems([{ data: { type: "trigger" } }]).join(" "),
    /paso de acción/
  );
  assert.match(
    publishProblems([
      { data: { type: "trigger" } },
      { data: { type: "trigger" } },
      { data: { type: "action" } },
    ]).join(" "),
    /más de un disparador/
  );
});

test("la pantalla de la corrida dice si corriste el borrador", () => {
  const sinPublicar = runVersionNotice(null, null);
  assert.equal(sinPublicar.kind, "draft");
  assert.match(sinPublicar.text, /nunca se publicó/);

  const borrador = runVersionNotice(null, 3);
  assert.equal(borrador.kind, "draft");
  assert.match(borrador.text, /borrador, no la versión publicada/);

  const publicada = runVersionNotice(3, 3);
  assert.equal(publicada.kind, "published");
  assert.match(publicada.text, /Versión publicada 3/);
});
