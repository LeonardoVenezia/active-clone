/**
 * MCP sobre JSON-RPC 2.0, sin transporte: recibe el cuerpo ya parseado y
 * devuelve la respuesta (o null cuando era una notificación). El transporte
 * HTTP vive en app/api/mcp/route.ts, así que esta capa se prueba offline.
 *
 * Métodos soportados: initialize, notifications/initialized, ping,
 * tools/list, tools/call. Cualquier otro responde -32601.
 */

import {
  MCP_PROTOCOL_VERSION,
  MCP_SUPPORTED_VERSIONS,
  SERVER_INFO,
} from "./protocol";
import { findTool, type McpContext, toolDefinitions } from "./tools";

export type RpcId = string | number | null;

export type RpcError = { code: number; message: string; data?: unknown };

export type RpcResponse = {
  jsonrpc: "2.0";
  id: RpcId;
  result?: unknown;
  error?: RpcError;
};

const PARSE_ERROR = -32_700;
const INVALID_REQUEST = -32_600;
const METHOD_NOT_FOUND = -32_601;
const INVALID_PARAMS = -32_602;
const INTERNAL_ERROR = -32_603;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const errorResponse = (
  id: RpcId,
  code: number,
  message: string,
  data?: unknown
): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  error: data === undefined ? { code, message } : { code, message, data },
});

const resultResponse = (id: RpcId, result: unknown): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  result,
});

function readId(raw: Record<string, unknown>): RpcId {
  const id = raw.id;
  return typeof id === "string" || typeof id === "number" ? id : null;
}

function initializeResult(params: Record<string, unknown>) {
  const asked = params.protocolVersion;
  const protocolVersion =
    typeof asked === "string" && MCP_SUPPORTED_VERSIONS.includes(asked)
      ? asked
      : MCP_PROTOCOL_VERSION;
  return {
    protocolVersion,
    capabilities: { tools: { listChanged: false } },
    serverInfo: SERVER_INFO,
    instructions:
      "Plataforma de workflows active-clone. Empezá por catalogo_componentes para conocer la página que podés publicar, y por workflow_listar para saber sobre qué workflow trabajar.",
  };
}

async function callTool(
  params: Record<string, unknown>,
  ctx: McpContext
): Promise<RpcResponse | RpcError> {
  const name = params.name;
  if (typeof name !== "string" || name.trim() === "") {
    return {
      code: INVALID_PARAMS,
      message: "Falta el nombre de la herramienta.",
    };
  }
  const tool = findTool(name);
  if (!tool) {
    return {
      code: INVALID_PARAMS,
      message: `No existe la herramienta "${name}".`,
    };
  }
  const rawArgs = params.arguments === undefined ? {} : params.arguments;
  if (!isRecord(rawArgs)) {
    return {
      code: INVALID_PARAMS,
      message: "arguments tiene que ser un objeto.",
    };
  }
  try {
    const result = await tool.handler(rawArgs, ctx);
    return {
      jsonrpc: "2.0",
      id: null,
      result: {
        content: [{ type: "text", text: result.texto }],
        structuredContent: result.contenido,
        ...(result.isError ? { isError: true } : {}),
      },
    };
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : "Error inesperado.";
    return {
      jsonrpc: "2.0",
      id: null,
      result: {
        content: [{ type: "text", text: `La herramienta falló: ${message}` }],
        isError: true,
      },
    };
  }
}

/** Una sola petición JSON-RPC. Null = no hay respuesta (notificación). */
export async function handleSingle(
  raw: unknown,
  ctx: McpContext
): Promise<RpcResponse | null> {
  if (!isRecord(raw)) {
    return errorResponse(
      null,
      INVALID_REQUEST,
      "La petición no es un objeto JSON-RPC."
    );
  }
  const id = readId(raw);
  const method = raw.method;
  if (typeof method !== "string") {
    return errorResponse(id, INVALID_REQUEST, "Falta method.");
  }
  const params = isRecord(raw.params) ? raw.params : {};
  switch (method) {
    case "initialize":
      return resultResponse(id, initializeResult(params));
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return resultResponse(id, {});
    case "tools/list":
      return resultResponse(id, { tools: toolDefinitions() });
    case "tools/call": {
      const outcome = await callTool(params, ctx);
      if ("code" in outcome) {
        return errorResponse(id, outcome.code, outcome.message);
      }
      return resultResponse(id, outcome.result);
    }
    default:
      return errorResponse(
        id,
        METHOD_NOT_FOUND,
        `Método no soportado: ${method}.`
      );
  }
}

export type RpcOutcome =
  | { kind: "none" }
  | { kind: "single"; response: RpcResponse }
  | { kind: "batch"; responses: RpcResponse[] };

/** Cuerpo completo del POST: una petición, un lote, o una notificación sin respuesta. */
export async function handleRpc(
  body: unknown,
  ctx: McpContext
): Promise<RpcOutcome> {
  if (Array.isArray(body)) {
    if (body.length === 0) {
      return {
        kind: "single",
        response: errorResponse(null, PARSE_ERROR, "Lote vacío."),
      };
    }
    const responses: RpcResponse[] = [];
    for (const item of body) {
      const response = await handleSingle(item, ctx);
      if (response) {
        responses.push(response);
      }
    }
    return responses.length === 0
      ? { kind: "none" }
      : { kind: "batch", responses };
  }
  const response = await handleSingle(body, ctx);
  return response ? { kind: "single", response } : { kind: "none" };
}

export const RPC_ERROR_CODES = {
  PARSE_ERROR,
  INVALID_REQUEST,
  METHOD_NOT_FOUND,
  INVALID_PARAMS,
  INTERNAL_ERROR,
} as const;
