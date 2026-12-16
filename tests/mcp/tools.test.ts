// Contratos de las herramientas MCP (lib/mcp/tools.ts): qué hace cada una,
// qué rechaza y con qué mensaje.

import assert from "node:assert/strict";
import test from "node:test";
import { memoryRepo } from "../../lib/datos/core";
import { findTool, type McpContext } from "../../lib/mcp/tools";
import { fakeWorkflows, stockPage, WORKFLOW_ID } from "../render/fixture";

const ctx = (overrides: Partial<McpContext> = {}): McpContext => ({
  organizacionId: "org-1",
  usuarioId: "user-1",
  repo: memoryRepo(),
  workflows: fakeWorkflows(),
  datosHabilitado: true,
  ...overrides,
});

const call = async (name: string, args: Record<string, unknown>, c = ctx()) => {
  const tool = findTool(name);
  // biome-ignore lint/suspicious/noMisplacedAssertion: helper usado sólo desde los tests de este archivo
  assert.ok(tool, `falta la herramienta ${name}`);
  return await tool.handler(args, c);
};

test("datos_definir_campos define y devuelve los campos", async () => {
  const result = await call("datos_definir_campos", {
    coleccion: "productos",
    campos: "sku:texto:obligatorio, stock:numero",
  });
  assert.equal(result.contenido.ok, true);
  const campos = result.contenido.campos as {
    name: string;
    required: boolean;
  }[];
  assert.equal(campos.length, 2);
  assert.equal(campos[0].required, true);
});

test("datos_definir_campos explica el error de formato", async () => {
  const result = await call("datos_definir_campos", {
    coleccion: "productos",
    campos: "sku:color",
  });
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.texto), /Tipo inválido/);
});

test("datos_guardar valida contra los campos y datos_listar los devuelve", async () => {
  const c = ctx();
  await call(
    "datos_definir_campos",
    {
      coleccion: "productos",
      campos: "sku:texto:obligatorio, stock:numero",
    },
    c
  );
  const rejected = await call(
    "datos_guardar",
    {
      coleccion: "productos",
      clave: "SKU-1",
      valor: { sku: "SKU-1", stock: "mucho" },
    },
    c
  );
  assert.equal(rejected.contenido.ok, false);
  const saved = await call(
    "datos_guardar",
    {
      coleccion: "productos",
      clave: "SKU-1",
      valor: { sku: "SKU-1", stock: 3 },
    },
    c
  );
  assert.equal(saved.contenido.ok, true);
  const listed = await call("datos_listar", { coleccion: "productos" }, c);
  assert.equal(listed.contenido.total, 1);
  const one = await call(
    "datos_obtener",
    { coleccion: "productos", clave: "SKU-1" },
    c
  );
  assert.equal(one.contenido.ok, true);
  const missing = await call(
    "datos_obtener",
    { coleccion: "productos", clave: "SKU-9" },
    c
  );
  assert.equal(missing.contenido.ok, false);
});

test("con Datos apagado las herramientas de datos no tocan nada", async () => {
  const result = await call(
    "datos_listar",
    { coleccion: "productos" },
    ctx({ datosHabilitado: false })
  );
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.texto), /no está habilitado/);
});

test("workflow_listar sólo ve los workflows de la empresa", async () => {
  const result = await call("workflow_listar", {});
  const workflows = result.contenido.workflows as { id: string }[];
  assert.deepEqual(
    workflows.map((w) => w.id),
    [WORKFLOW_ID]
  );
});

test("pagina_publicar devuelve los errores con su ruta", async () => {
  const page = stockPage();
  (page.raiz as { hijos: Record<string, unknown>[] }).hijos.push({
    tipo: "carousel",
  });
  const result = await call("pagina_publicar", {
    workflowId: WORKFLOW_ID,
    pagina: page,
  });
  assert.equal(result.contenido.ok, false);
  const errores = result.contenido.errores as { ruta: string }[];
  assert.ok(errores.some((e) => e.ruta === "raiz.hijos[4].tipo"));
});

test("pagina_publicar avisa si el workflow no existe", async () => {
  const result = await call("pagina_publicar", {
    workflowId: "wf-nada",
    pagina: stockPage(),
  });
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.texto), /No existe el workflow/);
});

test("workflow_ejecutar arranca la corrida y devuelve el id", async () => {
  const workflows = fakeWorkflows();
  const c = ctx({ workflows });
  const result = await call(
    "workflow_ejecutar",
    { workflowId: WORKFLOW_ID, input: { desde: "mcp" } },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.ejecucionId, "exec-1");
  assert.deepEqual(workflows.corridas, [
    { workflowId: WORKFLOW_ID, input: { desde: "mcp" } },
  ]);
});

test("workflow_ejecutar no arranca nada si el workflow no es de la empresa", async () => {
  const workflows = fakeWorkflows();
  const result = await call(
    "workflow_ejecutar",
    { workflowId: "wf-ajeno" },
    ctx({ workflows })
  );
  assert.equal(result.contenido.ok, false);
  assert.equal(workflows.corridas.length, 0);
});

test("pagina_leer sin página publicada lo dice sin romper", async () => {
  const result = await call("pagina_leer", { workflowId: WORKFLOW_ID });
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.publicada, false);
});
