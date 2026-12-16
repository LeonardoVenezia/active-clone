// Contratos de la especificación json-render (lib/render/spec.ts):
// catálogo cerrado, errores con ruta, límites y reglas de conjunto.

import assert from "node:assert/strict";
import test from "node:test";
import { SPEC_LIMITS } from "../../lib/render/catalog";
import {
  formAction,
  formNode,
  parsePageSpec,
  primaryCollection,
  specCollections,
} from "../../lib/render/spec";
import { stockPage, workflowCallPage } from "./fixture";

const errorsOf = (input: unknown): string[] => {
  const result = parsePageSpec(input);
  // biome-ignore lint/suspicious/noMisplacedAssertion: helper usado sólo desde los tests de este archivo
  assert.equal(result.ok, false);
  return result.ok ? [] : result.errores.map((e) => e.ruta);
};

test("acepta la página de ejemplo del caso chico", () => {
  const result = parsePageSpec(stockPage());
  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  assert.equal(result.spec.titulo, "Stock bajo");
  assert.equal(result.spec.acciones.length, 4);
  assert.equal(result.spec.raiz.tipo, "page");
  assert.equal(result.spec.raiz.hijos.length, 4);
  assert.equal(primaryCollection(result.spec), "productos");
  assert.equal(formAction(result.spec)?.campoClave, "sku");
  assert.deepEqual(specCollections(result.spec), ["productos"]);
});

test("rechaza lo que no es un objeto", () => {
  assert.deepEqual(errorsOf(null), [""]);
  assert.deepEqual(errorsOf("pagina"), [""]);
  assert.deepEqual(errorsOf([]), [""]);
});

test("exige version 1 y título", () => {
  const page = { ...stockPage(), version: undefined, titulo: undefined };
  const rutas = errorsOf(page);
  assert.ok(rutas.includes("version"));
  assert.ok(rutas.includes("titulo"));
});

test("rechaza componentes y propiedades fuera del catálogo, con su ruta", () => {
  const page = stockPage();
  const root = page.raiz as { hijos: Record<string, unknown>[] };
  root.hijos.push({ tipo: "carousel", props: {} });
  const table = root.hijos[1] as { props: Record<string, unknown> };
  table.props.color = "rojo";
  const rutas = errorsOf(page);
  assert.ok(rutas.includes("raiz.hijos[4].tipo"));
  assert.ok(rutas.includes("raiz.hijos[1].props"));
});

test("rechaza props que no son de texto, colección inválida y columna repetida", () => {
  const page = stockPage();
  const root = page.raiz as { hijos: Record<string, unknown>[] };
  root.hijos[0] = { tipo: "heading", props: { texto: 42 } };
  const table = root.hijos[1] as { props: Record<string, unknown> };
  table.props.coleccion = "Productos!";
  table.props.columnas = [{ campo: "sku" }, { campo: "sku" }];
  const rutas = errorsOf(page);
  assert.ok(rutas.includes("raiz.hijos[0].props.texto"));
  assert.ok(rutas.includes("raiz.hijos[1].props.coleccion"));
  assert.ok(rutas.includes("raiz.hijos[1].props.columnas[1]"));
});

test("las acciones de fila tienen que existir y escribir en la misma colección", () => {
  const page = stockPage();
  const acciones = page.acciones as Record<string, unknown>[];
  acciones[2] = {
    id: "reponer",
    tipo: "marcar_campo",
    coleccion: "otra",
    campo: "estado",
  };
  const rutas = errorsOf(page);
  assert.ok(rutas.includes("raiz.hijos[1].props.acciones[0].accion"));
});

test("una sola acción por tipo y un solo campo marcado", () => {
  const page = stockPage();
  const acciones = page.acciones as Record<string, unknown>[];
  acciones.push({ id: "ejecutar2", tipo: "ejecutar_workflow" });
  acciones.push({
    id: "archivar",
    tipo: "marcar_campo",
    coleccion: "productos",
    campo: "archivado",
  });
  const rutas = errorsOf(page);
  assert.ok(rutas.includes("acciones"));
});

test("el formulario sólo usa guardar_registro y el botón suelto sólo ejecuta", () => {
  const page = stockPage();
  const root = page.raiz as { hijos: Record<string, unknown>[] };
  root.hijos[2] = { tipo: "form", props: { accion: "reponer" } };
  root.hijos[3] = {
    tipo: "button",
    props: { accion: "reponer", texto: "Reponer" },
  };
  const rutas = errorsOf(page);
  assert.ok(rutas.includes("raiz.hijos[2].props.accion"));
  assert.ok(rutas.includes("raiz.hijos[3].props.accion"));
});

test("la raíz tiene que ser page y respeta el tope de nodos", () => {
  const notPage = stockPage();
  notPage.raiz = { tipo: "section", props: {}, hijos: [] };
  assert.ok(errorsOf(notPage).includes("raiz.tipo"));

  const tooMany = stockPage();
  const root = tooMany.raiz as { hijos: Record<string, unknown>[] };
  root.hijos = Array.from({ length: SPEC_LIMITS.maxNodes }, () => ({
    tipo: "divider",
    props: {},
  }));
  assert.ok(
    errorsOf(tooMany).includes(`raiz.hijos[${SPEC_LIMITS.maxNodes - 1}]`)
  );
});

test("un formulario que llama al workflow declara sus propios campos", () => {
  const result = parsePageSpec(workflowCallPage());
  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }
  const form = formNode(result.spec);
  assert.ok(form);
  const campos = form?.props.campos as { nombre: string; tipo: string }[];
  assert.deepEqual(
    campos.map((c) => `${c.nombre}:${c.tipo}`),
    ["sku:texto", "cantidad:numero"]
  );
  assert.deepEqual(specCollections(result.spec), []);
});

test("llamar al workflow sin campos, o con campos y guardar_registro, se rechaza", () => {
  const sinCampos = workflowCallPage();
  const formSin = (sinCampos.raiz as { hijos: Record<string, unknown>[] })
    .hijos[0];
  (formSin as { props: Record<string, unknown> }).props.campos = [];
  assert.ok(errorsOf(sinCampos).includes("raiz.hijos[0].props.campos"));

  const conCamposYGuardar = stockPage();
  const root = conCamposYGuardar.raiz as { hijos: Record<string, unknown>[] };
  (root.hijos[2] as { props: Record<string, unknown> }).props.campos = [
    { nombre: "sku", tipo: "texto" },
  ];
  assert.ok(errorsOf(conCamposYGuardar).includes("raiz.hijos[2].props.campos"));
});

test("sólo puede haber una acción que corra el workflow", () => {
  const page = workflowCallPage();
  (page.acciones as Record<string, unknown>[]).push({
    id: "otra",
    tipo: "ejecutar_workflow",
  });
  assert.ok(errorsOf(page).includes("acciones"));
});

test("los nombres de colección y campo coinciden con los que acepta Datos", () => {
  const page = stockPage();
  const acciones = page.acciones as Record<string, unknown>[];
  acciones[1] = {
    id: "guardar_producto",
    tipo: "guardar_registro",
    coleccion: "Productos-2026",
  };
  const rutas = errorsOf(page);
  assert.ok(rutas.includes("acciones[1].coleccion"));
});
