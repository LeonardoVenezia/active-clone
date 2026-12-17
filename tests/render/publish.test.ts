// Contratos de la página publicada en el nodo Frontend (lib/render/published.ts):
// ida y vuelta de la especificación y traducción a la config que ya usa el panel.

import assert from "node:assert/strict";
import test from "node:test";
import {
  applyPageSpecToNodes,
  deriveFrontendConfig,
  frontendNode,
  pageSpecFromNodes,
  RENDER_SPEC_KEY,
} from "../../lib/render/published";
import { parsePageSpec } from "../../lib/render/spec";
import { stockPage, workflowCallPage, workflowNodes } from "./fixture";

const parsed = () => {
  const result = parsePageSpec(stockPage());
  // biome-ignore lint/suspicious/noMisplacedAssertion: helper usado sólo desde los tests de este archivo
  assert.equal(result.ok, true);
  if (!result.ok) {
    throw new Error("fixture inválida");
  }
  return result.spec;
};

test("la config derivada es la que ya entiende el panel", () => {
  const { config, advertencias } = deriveFrontendConfig(parsed());
  assert.equal(config.title, "Stock bajo");
  assert.equal(config.collection, "productos");
  assert.equal(config.showRun, "true");
  assert.equal(config.showForm, "true");
  assert.equal(config.keyField, "sku");
  assert.equal(config.actionField, "estado");
  assert.equal(config.actions, "reponer=Reponer,descartar=Descartar");
  assert.deepEqual(advertencias, []);
  assert.ok(JSON.parse(config[RENDER_SPEC_KEY]).raiz);
});

test("una página que llama al workflow habilita la corrida", () => {
  const spec = parsePageSpec(workflowCallPage());
  assert.equal(spec.ok, true);
  if (!spec.ok) {
    return;
  }
  const { config } = deriveFrontendConfig(spec.spec);
  // showRun es lo que autoriza /api/frontend/<id>/run: sin esto la página no podría llamar.
  assert.equal(config.showRun, "true");
  assert.equal(config.showForm, "true");
  assert.equal(config.collection, "");
});

test("publicar y leer la página da la misma especificación", () => {
  const applied = applyPageSpecToNodes(workflowNodes(), parsed());
  assert.equal(applied.ok, true);
  if (!applied.ok) {
    return;
  }
  const spec = pageSpecFromNodes(applied.nodes);
  assert.ok(spec);
  assert.deepEqual(spec, parsed());
});

test("publicar no muta los nodos que recibe y conserva el resto de la config", () => {
  const nodes = workflowNodes();
  const before = JSON.stringify(nodes);
  const applied = applyPageSpecToNodes(nodes, parsed());
  assert.equal(applied.ok, true);
  assert.equal(JSON.stringify(nodes), before);
  const node = frontendNode(nodes);
  assert.equal(node?.config.collection, "coleccion_vieja");
});

test("sin nodo Frontend no se publica", () => {
  const applied = applyPageSpecToNodes(
    [{ data: { config: { actionType: "Manual" } } }],
    parsed()
  );
  assert.equal(applied.ok, false);
});

test("una página sin colección se publica igual, con advertencia", () => {
  const page = stockPage();
  const root = page.raiz as { hijos: Record<string, unknown>[] };
  root.hijos = [
    { tipo: "heading", props: { texto: "Sólo un título" } },
    { tipo: "button", props: { accion: "ejecutar", texto: "Correr" } },
  ];
  const spec = parsePageSpec(page);
  assert.equal(spec.ok, true);
  if (!spec.ok) {
    return;
  }
  const applied = applyPageSpecToNodes(workflowNodes(), spec.spec);
  assert.equal(applied.ok, true);
  if (applied.ok) {
    assert.equal(applied.advertencias.length, 1);
    assert.match(applied.advertencias[0], /sólo llama al workflow/);
  }
});

test("una especificación guardada inválida no se toma como publicada", () => {
  const nodes = workflowNodes();
  const node = frontendNode(nodes);
  assert.ok(node);
  if (node) {
    (
      nodes[node.index] as { data: { config: Record<string, unknown> } }
    ).data.config[RENDER_SPEC_KEY] = '{"version":1,"titulo":""}';
  }
  assert.equal(pageSpecFromNodes(nodes), null);
  assert.equal(pageSpecFromNodes("nada"), null);
});
