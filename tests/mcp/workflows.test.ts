// Contratos de la superficie de workflows por MCP: crear, editar, leer y
// ejecutar con la regla de plata. Lo que se prueba acá es lo que un agente
// externo puede hacer solo y lo que tiene que dejar para una persona.

import assert from "node:assert/strict";
import test from "node:test";
import { memoryRepo } from "../../lib/datos/core";
import { bloqueosParaEjecutar } from "../../lib/mcp/guards";
import { findTool, type McpContext } from "../../lib/mcp/tools";
import { fakeWorkflows, WORKFLOW_ID } from "../render/fixture";

const ctx = (overrides: Partial<McpContext> = {}): McpContext => {
  const workflows = fakeWorkflows();
  return {
    organizacionId: "org-1",
    usuarioId: "user-1",
    repo: memoryRepo(),
    workflows: { ...workflows, ...(overrides.workflows ?? {}) },
    datosHabilitado: true,
    ...overrides,
  };
};

const call = async (
  name: string,
  args: Record<string, unknown>,
  c = ctx()
) => {
  const tool = findTool(name);
  // biome-ignore lint/suspicious/noMisplacedAssertion: helper usado sólo desde los tests de este archivo
  assert.ok(tool, `falta la herramienta ${name}`);
  return await tool.handler(args, c);
};

const disparador = (id = "inicio") => ({
  id,
  type: "trigger",
  position: { x: 0, y: 0 },
  data: {
    label: "Inicio",
    type: "trigger",
    config: { triggerType: "Manual" },
  },
});

const paso = (id: string, label: string, actionType: string, extra = {}) => ({
  id,
  type: "action",
  position: { x: 0, y: 120 },
  data: { label, type: "action", config: { actionType, ...extra } },
});

const conectar = (source: string, target: string) => ({
  id: `e-${source}-${target}`,
  source,
  target,
});

test("workflow_crear sin nodos arranca con disparador Manual y queda como borrador", async () => {
  const c = ctx();
  const result = await call("workflow_crear", { nombre: "Reponer stock" }, c);
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.borrador, true);
  const resumen = result.contenido.resumen as {
    pasos: { accion: string }[];
  };
  assert.equal(resumen.pasos.length, 1);
  assert.equal(resumen.pasos[0].accion, "Disparador: Manual");
  assert.match(result.texto, /No queda activo/);
});

test("workflow_crear rechaza un grafo que no cierra y no guarda nada", async () => {
  const c = ctx();
  const result = await call(
    "workflow_crear",
    {
      nombre: "Roto",
      nodos: [disparador()],
      aristas: [conectar("inicio", "no-existe")],
    },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.equal(result.isError, true);
  const errores = result.contenido.errores as string[];
  assert.ok(errores.some((e) => e.includes("no-existe")));
  assert.equal((c.workflows as { store: Map<string, unknown> }).store.size, 1);
});

test("workflow_editar guarda nodos y aristas y dice si un agente puede correrlo", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("guardar", "Guardar SKU", "Datos", {
      collection: "productos",
      key: "SKU-1",
      value: { sku: "SKU-1" },
    }),
  ];
  const result = await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "guardar")] },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.puedeEjecutarAgente, true);
  const guardado = await call("workflow_obtener", { workflowId: WORKFLOW_ID }, c);
  const resumen = guardado.contenido.resumen as { pasos: unknown[] };
  assert.equal(resumen.pasos.length, 2);
});

test("workflow_editar rechaza un grafo inválido y deja el workflow como estaba", async () => {
  const c = ctx();
  const result = await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos: [disparador()],
      aristas: [conectar("inicio", "fantasma")],
    },
    c
  );
  assert.equal(result.contenido.ok, false);
  const original = await call("workflow_obtener", { workflowId: WORKFLOW_ID }, c);
  const resumen = original.contenido.resumen as { pasos: unknown[] };
  assert.equal(resumen.pasos.length, 2);
});

test("workflow_obtener de un id de otro proyecto enseña cómo seguir", async () => {
  const result = await call("workflow_obtener", { workflowId: "wf-ajeno" });
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.contenido.comoSeguir), /workflow_listar/);
  assert.match(String(result.contenido.quienPuede), /dueño del proyecto/);
  assert.match(String(result.contenido.donde), /Claves de agente/);
});

test("un workflow con un paso de pago no se ejecuta y el error dice quién lo destraba", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("cobrar", "Cobrar seña", "mercadopago/create-payment"),
  ];
  await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "cobrar")] },
    c
  );
  const result = await call("workflow_ejecutar", { workflowId: WORKFLOW_ID }, c);
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /puede mover plata/);
  assert.match(String(result.contenido.quienPuede), /dueño del proyecto/);
  assert.match(String(result.contenido.donde), /Ejecutar/);
  const corridas = (c.workflows as { corridas: unknown[] }).corridas;
  assert.equal(corridas.length, 0);
});

test("un workflow con una integración que no cobra tampoco se ejecuta, y se explica por qué", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("mail", "Enviar mail", "resend/send-email"),
  ];
  await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "mail")] },
    c
  );
  const result = await call("workflow_ejecutar", { workflowId: WORKFLOW_ID }, c);
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /servicio externo/);
  assert.equal((c.workflows as { corridas: unknown[] }).corridas.length, 0);
});

test("un workflow de Datos y Fórmula sí se ejecuta desde el agente", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("calcular", "Calcular", "Fórmula", { expression: "1 + 1" }),
    paso("guardar", "Guardar", "Datos", { collection: "productos" }),
  ];
  await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos,
      aristas: [conectar("inicio", "calcular"), conectar("calcular", "guardar")],
    },
    c
  );
  const result = await call(
    "workflow_ejecutar",
    { workflowId: WORKFLOW_ID, input: { sku: "SKU-1" } },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal((c.workflows as { corridas: unknown[] }).corridas.length, 1);
});

test("el bloqueo mira también los pasos de adentro de un Loop", () => {
  const nodos = [
    disparador(),
    {
      id: "loop",
      type: "action",
      data: {
        label: "Por cada producto",
        type: "action",
        config: {
          actionType: "Loop",
          steps: [
            { id: "s1", label: "Cobrar", actionType: "mercadopago/create-payment" },
          ],
        },
      },
    },
  ];
  const bloqueos = bloqueosParaEjecutar(nodos);
  assert.equal(bloqueos.length, 1);
  assert.equal(bloqueos[0].clase, "dinero");
  assert.match(bloqueos[0].nodo, /Por cada producto › Cobrar/);
});

test("datos_borrar borra un registro y avisa cuando no existía", async () => {
  const c = ctx();
  await call(
    "datos_guardar",
    { coleccion: "productos", clave: "SKU-1", valor: { sku: "SKU-1" } },
    c
  );
  const borrado = await call(
    "datos_borrar",
    { coleccion: "productos", clave: "SKU-1" },
    c
  );
  assert.equal(borrado.contenido.borrado, true);
  const listado = await call("datos_listar", { coleccion: "productos" }, c);
  assert.equal(listado.contenido.total, 0);
  const otraVez = await call(
    "datos_borrar",
    { coleccion: "productos", clave: "SKU-1" },
    c
  );
  assert.equal(otraVez.contenido.ok, false);
  assert.match(otraVez.texto, /No existía/);
});

test("una clave sin alcance de escritura no crea workflows y el error dice dónde se cambia", async () => {
  const c = ctx({ permisos: { alcances: ["workflows:leer"] } });
  const result = await call("workflow_crear", { nombre: "No debería" }, c);
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.contenido.error), /workflows:escribir/);
  assert.match(String(result.contenido.donde), /Claves de agente/);
  assert.equal((c.workflows as { store: Map<string, unknown> }).store.size, 1);
});

test("una clave de sólo lectura lee workflows pero no toca Datos", async () => {
  const c = ctx({ permisos: { alcances: ["workflows:leer"] } });
  const listado = await call("workflow_listar", {}, c);
  assert.equal(listado.contenido.ok, true);
  const guardado = await call(
    "datos_guardar",
    { coleccion: "productos", clave: "SKU-9", valor: { sku: "SKU-9" } },
    c
  );
  assert.equal(guardado.contenido.ok, false);
  assert.match(String(guardado.contenido.error), /datos:escribir/);
});

test("sin permisos (clave vieja de la cuenta) todo sigue funcionando como antes", async () => {
  const c = ctx();
  const result = await call("workflow_crear", { nombre: "Clave vieja" }, c);
  assert.equal(result.contenido.ok, true);
});

test("Datos queda separado por proyecto: dos proyectos no se ven los registros", async () => {
  const repo = memoryRepo();
  const uno = ctx({ repo, proyectoId: "proy-uno" });
  const dos = ctx({ repo, proyectoId: "proy-dos" });
  await call(
    "datos_guardar",
    { coleccion: "productos", clave: "SKU-1", valor: { sku: "SKU-1" } },
    uno
  );
  const enUno = await call("datos_listar", { coleccion: "productos" }, uno);
  const enDos = await call("datos_listar", { coleccion: "productos" }, dos);
  assert.equal(enUno.contenido.total, 1);
  assert.equal(enDos.contenido.total, 0);
});

test("workflow_borrar borra un borrador sin corridas", async () => {
  const c = ctx();
  const creado = await call("workflow_crear", { nombre: "Para borrar" }, c);
  const id = creado.contenido.workflowId as string;
  const borrado = await call("workflow_borrar", { workflowId: id }, c);
  assert.equal(borrado.contenido.ok, true);
  assert.match(borrado.texto, /no tenía corridas/);
  const listado = await call("workflow_listar", {}, c);
  const nombres = (listado.contenido.workflows as { id: string }[]).map((w) => w.id);
  assert.ok(!nombres.includes(id));
});

test("workflow_borrar no borra un workflow activo y dice donde pausarlo", async () => {
  const c = ctx();
  const store = (c.workflows as { store: Map<string, { activo: boolean }> }).store;
  const original = store.get(WORKFLOW_ID);
  if (original) {
    store.set(WORKFLOW_ID, { ...original, activo: true });
  }
  const result = await call("workflow_borrar", { workflowId: WORKFLOW_ID }, c);
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /está activo/);
  assert.match(String(result.contenido.donde), /Activar o Pausar/);
  assert.ok(store.has(WORKFLOW_ID));
});

test("workflow_borrar pide confirmacion cuando hay corridas y las cuenta", async () => {
  const c = ctx();
  const primera = await call("workflow_borrar", { workflowId: WORKFLOW_ID }, c);
  assert.equal(primera.contenido.ok, false);
  assert.match(primera.texto, /2 corrida/);
  assert.equal(primera.contenido.corridas, 2);
  assert.ok((c.workflows as { store: Map<string, unknown> }).store.has(WORKFLOW_ID));
  const segunda = await call(
    "workflow_borrar",
    { workflowId: WORKFLOW_ID, confirmar: true },
    c
  );
  assert.equal(segunda.contenido.ok, true);
  assert.equal(segunda.contenido.corridas, 2);
  assert.ok(!(c.workflows as { store: Map<string, unknown> }).store.has(WORKFLOW_ID));
});

test("workflow_borrar necesita su propio alcance", async () => {
  const c = ctx({ permisos: { alcances: ["workflows:leer", "workflows:escribir"] } });
  const result = await call("workflow_borrar", { workflowId: WORKFLOW_ID }, c);
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.contenido.error), /workflows:borrar/);
});
