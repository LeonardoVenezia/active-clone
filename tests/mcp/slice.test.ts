// Corte vertical del caso chico: un agente, sólo por MCP, define la colección,
// carga registros, publica la página y lee lo que ve la persona. Después se
// aplica una acción de fila y se verifica que el registro cambió y que la
// página lo muestra. Todo con el repositorio en memoria, sin base ni red.

import assert from "node:assert/strict";
import test from "node:test";
import { datosRead, datosSave, memoryRepo } from "../../lib/datos/core";
import { handleRpc } from "../../lib/mcp/rpc";
import type { McpContext } from "../../lib/mcp/tools";
import { resolvePublishedPage } from "../../lib/render/data";
import { pageSpecFromNodes } from "../../lib/render/published";
import { outlinePage, resolvePage } from "../../lib/render/resolve";
import {
  fakeWorkflows,
  stockPage,
  WORKFLOW_ID,
  workflowCallPage,
} from "../render/fixture";

type CallResult = { contenido: Record<string, unknown>; texto: string };

let nextId = 100;
async function tool(
  ctx: McpContext,
  name: string,
  args: Record<string, unknown>
): Promise<CallResult> {
  nextId += 1;
  const outcome = await handleRpc(
    {
      jsonrpc: "2.0",
      id: nextId,
      method: "tools/call",
      params: { name, arguments: args },
    },
    ctx
  );
  // biome-ignore lint/suspicious/noMisplacedAssertion: helper usado sólo desde los tests de este archivo
  assert.equal(outcome.kind, "single");
  if (outcome.kind !== "single") {
    throw new Error("sin respuesta");
  }
  // biome-ignore lint/suspicious/noMisplacedAssertion: helper usado sólo desde los tests de este archivo
  assert.equal(
    outcome.response.error,
    undefined,
    JSON.stringify(outcome.response.error)
  );
  const result = outcome.response.result as {
    content: { text: string }[];
    structuredContent: Record<string, unknown>;
  };
  return { contenido: result.structuredContent, texto: result.content[0].text };
}

test("un agente arma el caso chico de punta a punta por MCP", async () => {
  const repo = memoryRepo();
  const workflows = fakeWorkflows();
  const ctx: McpContext = {
    organizacionId: "org-qa",
    usuarioId: "user-qa",
    repo,
    workflows,
    datosHabilitado: true,
  };

  // 1. El agente se presenta y descubre qué puede hacer.
  const init = await handleRpc(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18" },
    },
    ctx
  );
  assert.equal(init.kind, "single");
  const catalogo = await tool(ctx, "catalogo_componentes", {});
  assert.equal(catalogo.contenido.ok, true);
  const componentes = (
    catalogo.contenido.catalogo as { componentes: { tipo: string }[] }
  ).componentes;
  assert.ok(componentes.some((c) => c.tipo === "table"));

  // 2. Elige el workflow de la empresa.
  const lista = await tool(ctx, "workflow_listar", {});
  assert.deepEqual(
    (lista.contenido.workflows as { id: string }[]).map((w) => w.id),
    [WORKFLOW_ID]
  );

  // 3. Define la colección y carga tres productos.
  const campos = await tool(ctx, "datos_definir_campos", {
    coleccion: "productos",
    campos: "sku:texto:obligatorio, stock:numero:obligatorio, estado:texto",
  });
  assert.equal(campos.contenido.ok, true);
  const productos = [
    { sku: "SKU-1", stock: 2, estado: "pendiente" },
    { sku: "SKU-2", stock: 0, estado: "pendiente" },
    { sku: "SKU-3", stock: 1, estado: "pendiente" },
  ];
  for (const producto of productos) {
    const saved = await tool(ctx, "datos_guardar", {
      coleccion: "productos",
      clave: producto.sku,
      valor: producto,
    });
    assert.equal(saved.contenido.ok, true);
  }

  // 4. Publica la página json-render y ve el resumen de lo que se va a mostrar.
  const publicada = await tool(ctx, "pagina_publicar", {
    workflowId: WORKFLOW_ID,
    pagina: stockPage(),
  });
  assert.equal(publicada.contenido.ok, true, publicada.texto);
  assert.equal(publicada.contenido.url, `/frontend/${WORKFLOW_ID}`);
  const resumen = publicada.contenido.resumen as string[];
  assert.ok(resumen.includes("Productos: 3"));
  assert.ok(resumen.some((l) => l.includes("SKU-1 | 2 | pendiente")));

  // 5. Lo que quedó guardado en el workflow es exactamente lo publicado.
  const guardado = await workflows.obtener(WORKFLOW_ID);
  assert.ok(guardado);
  const spec = pageSpecFromNodes(guardado?.nodos);
  assert.ok(spec);
  assert.equal(spec?.titulo, "Stock bajo");

  // 6. Una acción de fila (el botón "Reponer") escribe estado=reponer en ese
  //    registro, igual que hace /api/frontend/[id]/action con la config derivada.
  const antes = await datosRead(
    repo,
    "org-qa",
    { collection: "productos", key: "SKU-1" },
    true
  );
  assert.equal(antes.success, true);
  if (antes.success && antes.record) {
    const base = antes.record.value as Record<string, unknown>;
    const applied = await datosSave(
      repo,
      "org-qa",
      {
        collection: "productos",
        key: "SKU-1",
        value: { ...base, estado: "reponer" },
      },
      true
    );
    assert.equal(applied.success, true);
  }

  // 7. El agente dispara el workflow desde MCP, sin abrir la app.
  const corrida = await tool(ctx, "workflow_ejecutar", {
    workflowId: WORKFLOW_ID,
    input: { origen: "mcp" },
  });
  assert.equal(corrida.contenido.ok, true, corrida.texto);
  assert.equal(corrida.contenido.ejecucionId, "exec-1");
  assert.deepEqual(workflows.corridas, [
    { workflowId: WORKFLOW_ID, input: { origen: "mcp" } },
  ]);

  // 8. La página leída de nuevo refleja el cambio, sin tocar nada más.
  const leida = await tool(ctx, "pagina_leer", { workflowId: WORKFLOW_ID });
  assert.equal(leida.contenido.publicada, true);
  assert.ok(spec);
  const plan = await resolvePublishedPage(repo, "org-qa", spec, true);
  const lineas = outlinePage(plan);
  assert.ok(lineas.some((l) => l.includes("SKU-1 | 2 | reponer")));
  assert.ok(lineas.some((l) => l.includes("SKU-2 | 0 | pendiente")));
  assert.ok(lineas.includes("Botón: Revisar stock"));
});

test("la página llama al workflow con un payload y recibe el resultado", async () => {
  const repo = memoryRepo();
  const workflows = fakeWorkflows();
  const ctx: McpContext = {
    organizacionId: "org-call",
    usuarioId: "user-call",
    repo,
    workflows,
    datosHabilitado: true,
  };

  // 1. El agente publica una página que no muestra datos: sólo llama.
  const publicada = await tool(ctx, "pagina_publicar", {
    workflowId: WORKFLOW_ID,
    pagina: workflowCallPage(),
  });
  assert.equal(publicada.contenido.ok, true, publicada.texto);

  // 2. El plan de la página trae sus campos y marca que llama al workflow.
  const guardado = await workflows.obtener(WORKFLOW_ID);
  const spec = pageSpecFromNodes(guardado?.nodos);
  assert.ok(spec);
  const plan = resolvePage(spec, {});
  const form = plan.nodos[0];
  assert.equal(form.tipo, "form");
  if (form.tipo === "form") {
    assert.equal(form.llamaWorkflow, true);
    assert.deepEqual(
      form.campos.map((c) => c.name),
      ["sku", "cantidad"]
    );
    assert.deepEqual(
      form.etiquetas.map((e) => e.etiqueta),
      ["SKU", "Cantidad"]
    );
  }

  // 3. La persona completa el formulario: los valores van al workflow.
  const corrida = await tool(ctx, "workflow_ejecutar", {
    workflowId: WORKFLOW_ID,
    input: { sku: "SKU-1", cantidad: "3" },
  });
  assert.equal(corrida.contenido.ok, true, corrida.texto);
  assert.deepEqual(workflows.corridas.at(-1), {
    workflowId: WORKFLOW_ID,
    input: { sku: "SKU-1", cantidad: "3" },
  });
  assert.equal(corrida.contenido.ejecucionId, "exec-1");
});

test("la página publicada no expone datos de otra empresa", async () => {
  const repo = memoryRepo();
  const workflows = fakeWorkflows();
  const ctx: McpContext = {
    organizacionId: "org-a",
    usuarioId: "user-a",
    repo,
    workflows,
    datosHabilitado: true,
  };
  await tool(ctx, "datos_definir_campos", {
    coleccion: "productos",
    campos: "sku:texto:obligatorio",
  });
  await tool(ctx, "datos_guardar", {
    coleccion: "productos",
    clave: "SKU-A",
    valor: { sku: "SKU-A" },
  });
  await tool(ctx, "pagina_publicar", {
    workflowId: WORKFLOW_ID,
    pagina: stockPage(),
  });

  const guardado = await workflows.obtener(WORKFLOW_ID);
  const spec = pageSpecFromNodes(guardado?.nodos);
  assert.ok(spec);
  assert.ok(spec);
  const plan = await resolvePublishedPage(repo, "org-b", spec, true);
  const lineas = outlinePage(plan);
  assert.ok(lineas.includes("Productos: 0"));
  assert.ok(!lineas.some((l) => l.includes("SKU-A")));
});
