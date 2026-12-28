// Contratos del transporte JSON-RPC de MCP (lib/mcp/rpc.ts): handshake,
// listado, llamadas, notificaciones y errores.

import assert from "node:assert/strict";
import test from "node:test";
import { memoryRepo } from "../../lib/datos/core";
import { MCP_PROTOCOL_VERSION } from "../../lib/mcp/protocol";
import { handleRpc } from "../../lib/mcp/rpc";
import type { McpContext } from "../../lib/mcp/tools";
import { fakeWorkflows } from "../render/fixture";

const ctx = (): McpContext => ({
  organizacionId: "org-1",
  usuarioId: "user-1",
  repo: memoryRepo(),
  workflows: fakeWorkflows(),
  datosHabilitado: true,
});

test("initialize devuelve protocolo, capacidades y servidor", async () => {
  const outcome = await handleRpc(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        clientInfo: { name: "test" },
      },
    },
    ctx()
  );
  assert.equal(outcome.kind, "single");
  if (outcome.kind !== "single") {
    return;
  }
  const result = outcome.response.result as {
    protocolVersion: string;
    capabilities: { tools: unknown };
    serverInfo: { name: string };
  };
  assert.equal(result.protocolVersion, MCP_PROTOCOL_VERSION);
  assert.ok(result.capabilities.tools);
  assert.equal(result.serverInfo.name, "active-clone");
});

test("initialize con una versión desconocida responde la nuestra", async () => {
  const outcome = await handleRpc(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: { protocolVersion: "1999-01-01" },
    },
    ctx()
  );
  assert.equal(outcome.kind, "single");
  if (outcome.kind !== "single") {
    return;
  }
  assert.equal(
    (outcome.response.result as { protocolVersion: string }).protocolVersion,
    MCP_PROTOCOL_VERSION
  );
});

test("notifications/initialized no responde", async () => {
  const outcome = await handleRpc(
    { jsonrpc: "2.0", method: "notifications/initialized" },
    ctx()
  );
  assert.equal(outcome.kind, "none");
});

test("tools/list publica las diecinueve herramientas con esquema", async () => {
  const outcome = await handleRpc(
    { jsonrpc: "2.0", id: 3, method: "tools/list" },
    ctx()
  );
  assert.equal(outcome.kind, "single");
  if (outcome.kind !== "single") {
    return;
  }
  const tools = (
    outcome.response.result as {
      tools: { name: string; inputSchema: unknown }[];
    }
  ).tools;
  assert.deepEqual(
    tools.map((t) => t.name),
    [
      "catalogo_componentes",
      "pasos_catalogo",
      "integraciones_catalogo",
      "datos_definir_campos",
      "datos_guardar",
      "datos_listar",
      "datos_colecciones",
      "datos_obtener",
      "datos_borrar",
      "workflow_listar",
      "workflow_obtener",
      "workflow_crear",
      "workflow_editar",
      "workflow_borrar",
      "workflow_ejecutar",
      "workflow_historial",
      "pagina_armar",
      "pagina_publicar",
      "pagina_leer",
    ]
  );
  assert.ok(tools.every((t) => typeof t.inputSchema === "object"));
});

test("tools/call devuelve contenido y structuredContent", async () => {
  const outcome = await handleRpc(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "catalogo_componentes", arguments: {} },
    },
    ctx()
  );
  assert.equal(outcome.kind, "single");
  if (outcome.kind !== "single") {
    return;
  }
  const result = outcome.response.result as {
    content: { type: string; text: string }[];
    structuredContent: { ok: boolean };
  };
  assert.equal(result.content[0].type, "text");
  assert.equal(result.structuredContent.ok, true);
});

test("método desconocido y herramienta desconocida son errores JSON-RPC", async () => {
  const unknownMethod = await handleRpc(
    { jsonrpc: "2.0", id: 5, method: "resources/list" },
    ctx()
  );
  assert.equal(unknownMethod.kind, "single");
  if (unknownMethod.kind === "single") {
    assert.equal(unknownMethod.response.error?.code, -32_601);
  }
  const unknownTool = await handleRpc(
    {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "borrar_todo" },
    },
    ctx()
  );
  assert.equal(unknownTool.kind, "single");
  if (unknownTool.kind === "single") {
    assert.equal(unknownTool.response.error?.code, -32_602);
  }
});

test("un lote se responde como lote y las notificaciones se descartan", async () => {
  const outcome = await handleRpc(
    [
      { jsonrpc: "2.0", id: 7, method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 8, method: "tools/list" },
    ],
    ctx()
  );
  assert.equal(outcome.kind, "batch");
  if (outcome.kind === "batch") {
    assert.deepEqual(
      outcome.responses.map((r) => r.id),
      [7, 8]
    );
  }
});

test("un cuerpo inválido no rompe el servidor", async () => {
  const outcome = await handleRpc("no soy json-rpc", ctx());
  assert.equal(outcome.kind, "single");
  if (outcome.kind === "single") {
    assert.equal(outcome.response.error?.code, -32_600);
  }
});
