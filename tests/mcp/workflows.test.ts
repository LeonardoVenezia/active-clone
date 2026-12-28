// Contratos de la superficie de workflows por MCP: crear, editar, leer y
// ejecutar con la regla de plata. Lo que se prueba acá es lo que un agente
// externo puede hacer solo y lo que tiene que dejar para una persona.

import assert from "node:assert/strict";
import test from "node:test";
import { datosAdd, datosApplyTogether, memoryRepo } from "../../lib/datos/core";
import { bloqueosParaEjecutar } from "../../lib/mcp/guards";
import {
  catalogoEnTexto,
  REFERENCIAS,
  validarPasos,
} from "../../lib/mcp/steps";
import {
  findTool,
  integracionesEnTexto,
  type McpContext,
} from "../../lib/mcp/tools";
import { fakeWorkflows, stockPage, WORKFLOW_ID } from "../render/fixture";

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

const call = async (name: string, args: Record<string, unknown>, c = ctx()) => {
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
  assert.equal(
    (c.workflows as unknown as { store: Map<string, unknown> }).store.size,
    1
  );
});

test("workflow_editar guarda nodos y aristas y dice si un agente puede correrlo", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("guardar", "Guardar SKU", "Datos", {
      operation: "save",
      collection: "productos",
      key: "SKU-1",
      value: { sku: "SKU-1" },
    }),
  ];
  const result = await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos,
      aristas: [conectar("inicio", "guardar")],
    },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.puedeEjecutarAgente, true);
  const guardado = await call(
    "workflow_obtener",
    { workflowId: WORKFLOW_ID },
    c
  );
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
  const original = await call(
    "workflow_obtener",
    { workflowId: WORKFLOW_ID },
    c
  );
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
    paso("cobrar", "Cobrar seña", "mercadopago/create-payment-link", {
      title: "Seña",
      unitPrice: 1000,
    }),
  ];
  await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "cobrar")] },
    c
  );
  const result = await call(
    "workflow_ejecutar",
    { workflowId: WORKFLOW_ID },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /puede mover plata/);
  assert.match(String(result.contenido.quienPuede), /dueño del proyecto/);
  assert.match(String(result.contenido.donde), /Ejecutar/);
  const corridas = (c.workflows as unknown as { corridas: unknown[] }).corridas;
  assert.equal(corridas.length, 0);
});

test("un workflow con una integración que no cobra tampoco se ejecuta, y se explica por qué", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("mail", "Enviar mail", "resend/send-email", {
      emailTo: "ventas@distribuidora-rosario.com.ar",
      emailSubject: "Hola",
      emailBody: "Texto",
    }),
  ];
  await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "mail")] },
    c
  );
  const result = await call(
    "workflow_ejecutar",
    { workflowId: WORKFLOW_ID },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /servicio externo/);
  assert.equal(
    (c.workflows as unknown as { corridas: unknown[] }).corridas.length,
    0
  );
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
      aristas: [
        conectar("inicio", "calcular"),
        conectar("calcular", "guardar"),
      ],
    },
    c
  );
  const result = await call(
    "workflow_ejecutar",
    { workflowId: WORKFLOW_ID, input: { sku: "SKU-1" } },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(
    (c.workflows as unknown as { corridas: unknown[] }).corridas.length,
    1
  );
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
            {
              id: "s1",
              label: "Cobrar",
              actionType: "mercadopago/create-payment-link",
            },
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
  assert.equal(
    (c.workflows as unknown as { store: Map<string, unknown> }).store.size,
    1
  );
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
  const nombres = (listado.contenido.workflows as { id: string }[]).map(
    (w) => w.id
  );
  assert.ok(!nombres.includes(id));
});

test("workflow_borrar no borra un workflow activo y dice donde pausarlo", async () => {
  const c = ctx();
  const store = (
    c.workflows as unknown as { store: Map<string, { activo: boolean }> }
  ).store;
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
  assert.ok(
    (c.workflows as unknown as { store: Map<string, unknown> }).store.has(
      WORKFLOW_ID
    )
  );
  const segunda = await call(
    "workflow_borrar",
    { workflowId: WORKFLOW_ID, confirmar: true },
    c
  );
  assert.equal(segunda.contenido.ok, true);
  assert.equal(segunda.contenido.corridas, 2);
  assert.ok(
    !(c.workflows as unknown as { store: Map<string, unknown> }).store.has(
      WORKFLOW_ID
    )
  );
});

test("workflow_borrar necesita su propio alcance", async () => {
  const c = ctx({
    permisos: { alcances: ["workflows:leer", "workflows:escribir"] },
  });
  const result = await call("workflow_borrar", { workflowId: WORKFLOW_ID }, c);
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.contenido.error), /workflows:borrar/);
});

test("workflow_editar rechaza una operacion de Datos que no existe y dice cual usar", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("restar", "Descontar stock", "Datos", {
      operation: "subtract",
      collection: "productos",
      key: "SKU-1",
      field: "stock",
      amount: 1,
    }),
  ];
  const result = await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "restar")] },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /subtract/);
  assert.match(result.texto, /amount negativo/);
  assert.match(result.texto, /Descontar stock/);
});

test("workflow_editar rechaza un actionType que no existe", async () => {
  const c = ctx();
  const nodos = [disparador(), paso("raro", "Paso raro", "Foo", {})];
  const result = await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "raro")] },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /"Foo" no es un paso que exista/);
  assert.match(result.texto, /Los que existen: Datos/);
});

test("workflow_editar rechaza un paso de Datos sin operacion", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("guardar", "Guardar", "Datos", {
      collection: "productos",
      key: "SKU-1",
      value: {},
    }),
  ];
  const result = await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos,
      aristas: [conectar("inicio", "guardar")],
    },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /no dice qué operación hace/);
});

test("una integracion no se rechaza: se guarda con advertencia y sin decir que esta listo", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("slack", "Avisar", "slack/send-message", {
      slackChannel: "#general",
      slackMessage: "Hola",
    }),
  ];
  const result = await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "slack")] },
    c
  );
  assert.equal(result.contenido.ok, true);
  const advertencias = result.contenido.advertencias as string[];
  assert.ok(advertencias.length > 0);
  assert.match(advertencias.join(" "), /integración/);
  assert.match(result.texto, /Revisalo en el editor/);
});

test("workflow_editar avisa cuando el guardado se lleva la pagina publicada", async () => {
  const c = ctx();
  const conPagina = [disparador(), paso("front", "Página", "Frontend", {})];
  const primero = await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos: conPagina,
      aristas: [conectar("inicio", "front")],
    },
    c
  );
  assert.equal(primero.contenido.ok, true, primero.texto);
  const publicada = await call(
    "pagina_armar",
    { workflowId: WORKFLOW_ID, pagina: stockPage() },
    c
  );
  assert.equal(publicada.contenido.ok, true, publicada.texto);

  const sinPagina = [
    disparador(),
    paso("guardar", "Guardar", "Datos", {
      operation: "save",
      collection: "productos",
      key: "SKU-1",
      value: { sku: "SKU-1" },
    }),
  ];
  const segundo = await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos: sinPagina,
      aristas: [conectar("inicio", "guardar")],
    },
    c
  );
  assert.equal(segundo.contenido.ok, true, segundo.texto);
  assert.match(
    (segundo.contenido.advertencias as string[]).join(" "),
    /página publicada/
  );
});

test("pasos_catalogo trae las operaciones de Datos y sus parametros", async () => {
  const c = ctx();
  const result = await call("pasos_catalogo", {}, c);
  assert.equal(result.contenido.ok, true);
  for (const op of [
    "save",
    "saveIfAbsent",
    "updateIfMatches",
    "add",
    "applyTogether",
    "read",
    "list",
    "fields",
  ]) {
    assert.match(result.texto, new RegExp(op));
  }
  assert.match(result.texto, /número negativo/);
  assert.match(result.texto, /Disparadores/);
});

// Colecciones de Datos: no confundir vacía con inexistente.

test("datos_listar distingue una coleccion que no existe de una vacia", async () => {
  const c = ctx();
  const vacia = await call("datos_listar", { coleccion: "fantasma" }, c);
  assert.equal(vacia.contenido.existe, false);
  assert.match(vacia.texto, /no existe en este proyecto/);
  await call(
    "datos_guardar",
    { coleccion: "productos", clave: "SKU-1", valor: { sku: "SKU-1" } },
    c
  );
  const conRegistros = await call(
    "datos_listar",
    { coleccion: "productos" },
    c
  );
  assert.equal(conRegistros.contenido.existe, true);
});

test("datos_colecciones lista con cuantos registros y que campos", async () => {
  const c = ctx();
  await call(
    "datos_guardar",
    { coleccion: "productos", clave: "SKU-1", valor: { sku: "SKU-1" } },
    c
  );
  await call(
    "datos_definir_campos",
    { coleccion: "productos", campos: "sku:texto:obligatorio" },
    c
  );
  const result = await call("datos_colecciones", {}, c);
  assert.equal(result.contenido.ok, true);
  const colecciones = result.contenido.colecciones as {
    coleccion: string;
    cantidad: number;
    campos: { name: string }[];
  }[];
  const productos = colecciones.find((x) => x.coleccion === "productos");
  assert.ok(productos);
  assert.equal(productos.cantidad, 1);
  assert.equal(productos.campos[0].name, "sku");
  assert.ok(!colecciones.some((x) => x.coleccion.startsWith("$")));
});

test("datos_colecciones incluye una base sin registros, con su id y nombre", async () => {
  const base = memoryRepo();
  const repo = {
    ...base,
    bases: async () => [
      {
        id: "base-abc12345",
        name: "Clientes 2026",
        collection: "clientes_2026",
      },
    ],
  };
  const c = ctx({ repo });
  const result = await call("datos_colecciones", {}, c);
  assert.equal(result.contenido.ok, true);
  const colecciones = result.contenido.colecciones as {
    id: string | null;
    nombre: string | null;
    clave: string;
    cantidad: number;
  }[];
  const nueva = colecciones.find((x) => x.clave === "clientes_2026");
  assert.ok(nueva, "la base sin registros tiene que aparecer");
  assert.equal(nueva.id, "base-abc12345");
  assert.equal(nueva.nombre, "Clientes 2026");
  assert.equal(nueva.cantidad, 0);
});

const frontendFalso = () => {
  const llamadas: Record<string, unknown>[] = [];
  return {
    llamadas,
    update: async (
      frontendId: string,
      body: Record<string, unknown>,
      _organizationId: string
    ) => {
      llamadas.push({ frontendId, ...body });
      return {
        ok: true as const,
        frontend: {
          id: frontendId,
          nombre: "Clientes",
          slug: "clientes-abc123",
          access: (body.access as string) ?? "publico",
          active: body.publicar === true,
        },
      };
    },
  };
};

test("pagina_publicar publica y devuelve slug y url", async () => {
  const f = frontendFalso();
  const c = ctx({ frontendUpdate: f.update });
  const result = await call(
    "pagina_publicar",
    {
      workflowId: WORKFLOW_ID,
      frontendId: "fe-abc12345",
      access: "publico",
      publicar: true,
    },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.slug, "clientes-abc123");
  assert.equal(result.contenido.url, "/f/clientes-abc123");
  assert.equal(result.contenido.publicado, true);
});

test("pagina_publicar exige clave de 6 o más si el acceso es con clave", async () => {
  const f = frontendFalso();
  const c = ctx({ frontendUpdate: f.update });
  const result = await call(
    "pagina_publicar",
    {
      workflowId: WORKFLOW_ID,
      frontendId: "fe-abc12345",
      access: "clave",
      clave: "123",
    },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.equal(f.llamadas.length, 0, "no tiene que llegar a publicar");
});

test("pagina_publicar exige workflowId y frontendId", async () => {
  const f = frontendFalso();
  const c = ctx({ frontendUpdate: f.update });
  const sinWorkflow = await call(
    "pagina_publicar",
    { frontendId: "fe-abc12345" },
    c
  );
  assert.equal(sinWorkflow.contenido.ok, false);
  const sinFrontend = await call(
    "pagina_publicar",
    { workflowId: WORKFLOW_ID },
    c
  );
  assert.equal(sinFrontend.contenido.ok, false);
});

const conBases = () => {
  const base = memoryRepo();
  return {
    ...base,
    bases: async () => [
      {
        id: "base-abc12345",
        name: "Clientes 2026",
        collection: "clientes_2026",
      },
    ],
  };
};

test("datos_guardar acepta baseId y escribe en la colección de la base", async () => {
  const c = ctx({ repo: conBases() });
  const result = await call(
    "datos_guardar",
    { baseId: "base-abc12345", clave: "C-1", valor: { nombre: "Ana" } },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.coleccion, "clientes_2026");
});

test("datos_guardar con baseId manda sobre la colección", async () => {
  const c = ctx({ repo: conBases() });
  const result = await call(
    "datos_guardar",
    {
      baseId: "base-abc12345",
      coleccion: "otra_cosa",
      clave: "C-1",
      valor: { nombre: "Ana" },
    },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.coleccion, "clientes_2026");
});

test("datos_guardar sin colección ni base pide una de las dos", async () => {
  const c = ctx({ repo: conBases() });
  const result = await call("datos_guardar", { clave: "C-1", valor: {} }, c);
  assert.equal(result.contenido.ok, false);
  assert.match(String(result.contenido.error), /Falta la colección o la base/);
});

test("datos_listar con una base que no es de la empresa no cae al nombre", async () => {
  const c = ctx({ repo: conBases() });
  const result = await call(
    "datos_listar",
    { baseId: "base-zzz99999", coleccion: "clientes_2026" },
    c
  );
  assert.equal(result.contenido.ok, false);
  assert.match(
    String(result.contenido.error),
    /Esa base no existe en esta empresa/
  );
});

test("datos_definir_campos avisa que los registros existentes no se validan", async () => {
  const c = ctx();
  await call(
    "datos_guardar",
    { coleccion: "productos", clave: "SKU-1", valor: { sku: "SKU-1" } },
    c
  );
  const result = await call(
    "datos_definir_campos",
    { coleccion: "productos", campos: "precio:numero:obligatorio" },
    c
  );
  assert.equal(result.contenido.ok, true);
  assert.equal(result.contenido.registrosExistentes, 1);
  assert.match(
    (result.contenido.advertencias as string[]).join(" "),
    /no se validan ahora/
  );
});

test("los pasos del proyecto y los de integracion no se rechazan: van con advertencia", async () => {
  const c = ctx();
  const config: Record<string, Record<string, unknown>> = {
    "Comparar Stock": { mlItems: "[]", tnProducts: "[]" },
    "HTTP Request": {},
    "Preparar Avisos": { eventos: "[]" },
  };
  for (const accion of ["Comparar Stock", "HTTP Request", "Preparar Avisos"]) {
    const nodos = [
      disparador(),
      paso("p", accion, accion, config[accion] ?? {}),
    ];
    const result = await call(
      "workflow_editar",
      { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "p")] },
      c
    );
    assert.equal(result.contenido.ok, true, `${accion}: ${result.texto}`);
    assert.ok((result.contenido.advertencias as string[]).length > 0, accion);
    assert.match(result.texto, /Revisalo en el editor/);
  }
});

test("una espera con minutos o segundos se acepta", async () => {
  const c = ctx();
  const nodos = [
    disparador(),
    paso("espera", "Esperar", "Delay", { durationMinutes: "5" }),
  ];
  const result = await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "espera")] },
    c
  );
  assert.equal(result.contenido.ok, true, result.texto);
});

test("el paso add no deja el stock en negativo aunque amount y min vengan como texto", async () => {
  const repo = memoryRepo();
  await repo.put("org", "productos", "YER-1KG", { sku: "YER-1KG", stock: 3 });
  const restar = await datosAdd(
    repo,
    "org",
    {
      collection: "productos",
      key: "YER-1KG",
      field: "stock",
      amount: "-5",
      min: "0",
    },
    true
  );
  assert.equal(restar.success, true);
  assert.equal((restar as { aplicado: boolean }).aplicado, false);
  assert.match(
    String((restar as { motivo?: string }).motivo),
    /por debajo del mínimo/
  );
  const despues = await repo.get("org", "productos", "YER-1KG");
  assert.equal((despues?.value as { stock: number }).stock, 3);

  const justo = await datosAdd(
    repo,
    "org",
    {
      collection: "productos",
      key: "YER-1KG",
      field: "stock",
      amount: "-3",
      min: "0",
    },
    true
  );
  assert.equal((justo as { aplicado: boolean }).aplicado, true);
  const cero = await repo.get("org", "productos", "YER-1KG");
  assert.equal((cero?.value as { stock: number }).stock, 0);

  const otraVez = await datosAdd(
    repo,
    "org",
    {
      collection: "productos",
      key: "YER-1KG",
      field: "stock",
      amount: "-1",
      min: "0",
    },
    true
  );
  assert.equal((otraVez as { aplicado: boolean }).aplicado, false);
  const sigueCero = await repo.get("org", "productos", "YER-1KG");
  assert.equal((sigueCero?.value as { stock: number }).stock, 0);
});

test("applyTogether tampoco deja el stock en negativo", async () => {
  const repo = memoryRepo();
  await repo.put("org", "productos", "YER-1KG", { sku: "YER-1KG", stock: 1 });
  const r = await datosApplyTogether(
    repo,
    "org",
    {
      operations: [
        {
          operation: "saveIfAbsent",
          collection: "pedidos",
          key: "PED-9",
          value: { pedido: "PED-9" },
        },
        {
          operation: "add",
          collection: "productos",
          key: "YER-1KG",
          field: "stock",
          amount: "-2",
          min: "0",
        },
      ],
    },
    true
  );
  assert.equal(r.success, true);
  assert.equal((r as { estado: string }).estado, "rechazado");
  const stock = await repo.get("org", "productos", "YER-1KG");
  assert.equal((stock?.value as { stock: number }).stock, 1);
  const pedido = await repo.get("org", "pedidos", "PED-9");
  assert.equal(pedido, null);
});

test("workflow_editar acepta operations como texto JSON, que es como lo devuelve workflow_obtener", async () => {
  const c = ctx();
  const operations = JSON.stringify([
    {
      operation: "add",
      collection: "productos",
      key: "YER-1KG",
      field: "stock",
      amount: "-1",
      min: "0",
    },
  ]);
  const nodos = [
    disparador(),
    paso("juntos", "Descontar", "Datos", {
      operation: "applyTogether",
      operations,
    }),
  ];
  const result = await call(
    "workflow_editar",
    { workflowId: WORKFLOW_ID, nodos, aristas: [conectar("inicio", "juntos")] },
    c
  );
  assert.equal(result.contenido.ok, true, result.texto);
});

test("una accion de integracion que no existe se rechaza, salvo con confirmar", () => {
  const conocidas = new Map([
    [
      "resend/send-email",
      { requeridos: ["emailTo", "emailSubject", "emailBody"] },
    ],
    ["resend/get-email", { requeridos: ["emailId"] }],
    ["slack/send-message", { requeridos: [] }],
  ]);
  const inventada = validarPasos(
    [disparador(), paso("mail", "Avisar", "zzz/qqq", {})],
    {
      integracionesConocidas: conocidas,
    }
  );
  assert.equal(inventada.errores.length, 1);
  assert.match(
    inventada.errores.join(" "),
    /no es una acción de integración que exista/
  );
  assert.match(inventada.errores.join(" "), /confirmar/);

  const conConfirmacion = validarPasos(
    [disparador(), paso("mail", "Avisar", "zzz/qqq", {})],
    {
      integracionesConocidas: conocidas,
      permitirIntegracionesDesconocidas: true,
    }
  );
  assert.equal(conConfirmacion.errores.length, 0);
  assert.match(
    conConfirmacion.advertencias.join(" "),
    /no es una acción de integración que exista/
  );

  const casi = validarPasos(
    [disparador(), paso("mail", "Avisar", "resend/send-mail", {})],
    {
      integracionesConocidas: conocidas,
    }
  );
  assert.match(
    casi.errores.join(" "),
    /De resend hay: resend\/send-email, resend\/get-email/
  );

  const buena = validarPasos(
    [
      disparador(),
      paso("mail", "Avisar", "resend/send-email", {
        emailTo: "cliente@ejemplo.com",
        emailSubject: "Tu pedido",
        emailBody: "Listo",
      }),
    ],
    { integracionesConocidas: conocidas }
  );
  assert.equal(buena.errores.length, 0);
  assert.doesNotMatch(buena.advertencias.join(" "), /no es una acción/);
});

test("a una integracion le faltan parametros obligatorios y se rechaza nombrandolos", () => {
  const conocidas = new Map([
    [
      "resend/send-email",
      { requeridos: ["emailTo", "emailSubject", "emailBody"] },
    ],
  ]);
  const r = validarPasos(
    [
      disparador(),
      paso("mail", "Avisar", "resend/send-email", { emailSubject: "Hola" }),
    ],
    { integracionesConocidas: conocidas }
  );
  assert.equal(r.errores.length, 1);
  assert.match(r.errores.join(" "), /le faltan "emailTo", "emailBody"/);
});

test("las referencias se documentan con la sintaxis que resuelve el motor", () => {
  assert.match(REFERENCIAS, /\{\{@idDelPaso:EtiquetaDelPaso\.campo\}\}/);
  assert.match(REFERENCIAS, /no la resuelve el motor/);
  const texto = catalogoEnTexto();
  assert.match(texto, /\{\{@/);
});

test("el texto del catalogo de integraciones trae acciones y parametros", () => {
  const texto = integracionesEnTexto([
    {
      integracion: "resend",
      nombre: "Resend",
      descripcion: "Send transactional emails",
      acciones: [
        {
          actionType: "resend/send-email",
          nombre: "Send Email",
          descripcion: "Send an email via Resend",
          parametros: [
            {
              nombre: "emailFrom",
              etiqueta: "From",
              tipo: "template-input",
              obligatorio: true,
              detalle: "",
            },
            {
              nombre: "emailTo",
              etiqueta: "To",
              tipo: "template-input",
              obligatorio: true,
              detalle: "",
            },
          ],
          devuelve: ["id: Email ID"],
          listas: [],
        },
      ],
    },
  ]);
  assert.match(texto, /resend\/send-email/);
  assert.match(
    texto,
    /Parámetros: emailFrom:template-input \(obligatorio\), emailTo:template-input \(obligatorio\)/
  );
  assert.match(texto, /Devuelve: id: Email ID/);
  assert.match(texto, /la corrida la dispara una persona/);
});

test("la condicion tiene un solo campo: condition", async () => {
  const c = ctx();
  const conCondition = [
    disparador(),
    paso("cond", "Si queda cero", "Condition", { condition: "1 > 0" }),
  ];
  const uno = await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos: conCondition,
      aristas: [conectar("inicio", "cond")],
    },
    c
  );
  assert.equal(uno.contenido.ok, true, uno.texto);
  assert.doesNotMatch(
    (uno.contenido.advertencias as string[]).join(" "),
    /el motor lee/
  );

  const conExpression = [
    disparador(),
    paso("cond", "Si queda cero", "Condition", { expression: "1 > 0" }),
  ];
  const dos = await call(
    "workflow_editar",
    {
      workflowId: WORKFLOW_ID,
      nodos: conExpression,
      aristas: [conectar("inicio", "cond")],
    },
    c
  );
  assert.equal(dos.contenido.ok, false, dos.texto);
  assert.match(dos.texto, /mandala en "condition"/);
});
