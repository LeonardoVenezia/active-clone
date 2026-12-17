/**
 * Superficie MCP de active-clone (v1).
 *
 * Un agente externo (Claude, ChatGPT, Cursor, el agente propio del usuario)
 * arma una solución completa contra la plataforma: define campos de una
 * colección de Datos, escribe registros, publica la página json-render y lee
 * lo que la persona va a ver. No hay código, HTML ni HTTP libre: cada
 * herramienta hace una operación que la plataforma ya ejecuta con
 * autorización de servidor.
 *
 * Módulo puro respecto de la red y la base: el repositorio y el puerto de
 * workflows se inyectan (pruebas offline con memoryRepo).
 */

import type { DatosRepo } from "../datos/core";
import {
  datosDefineFields,
  datosList,
  datosRead,
  datosSave,
} from "../datos/core";
import { catalogForAgent, SPEC_LIMITS, SPEC_VERSION } from "../render/catalog";
import { resolvePublishedPage } from "../render/data";
import { applyPageSpecToNodes, pageSpecFromNodes } from "../render/published";
import { outlinePage } from "../render/resolve";
import { parsePageSpec } from "../render/spec";

export type WorkflowSummary = {
  id: string;
  nombre: string;
  actualizado: string;
};

export type WorkflowDetail = WorkflowSummary & {
  nodos: unknown[];
  aristas: unknown[];
};

/** Pedido de corrida: el workflow tal como está guardado y los datos de entrada. */
export type RunRequest = {
  workflowId: string;
  nodos: unknown[];
  aristas: unknown[];
  input: Record<string, unknown>;
};

export type RunOutcome =
  | { ok: true; ejecucionId: string }
  | { ok: false; error: string };

/** Una corrida tal como la lee un agente: poco por defecto, sin logs. */
export type ExecutionSummary = {
  ejecucionId: string;
  estado: string;
  inicio: string;
  fin: string | null;
  duracionMs: number | null;
  entrada: unknown;
  salida: unknown;
  error: string | null;
};

/** Un paso de una corrida, sin sus payloads. */
export type ExecutionStep = {
  nodo: string;
  tipo: string;
  estado: string;
  inicio: string;
  duracionMs: number | null;
  error: string | null;
};

export type HistoryPage = {
  total: number;
  ejecuciones: ExecutionSummary[];
};

export type ExecutionDetail = {
  ejecucion: ExecutionSummary;
  pasos: ExecutionStep[];
  totalPasos: number;
};

/** Lo que la superficie MCP necesita de los workflows (sin acoplarse a Drizzle). */
export type WorkflowPort = {
  listar(): Promise<WorkflowSummary[]>;
  obtener(id: string): Promise<WorkflowDetail | null>;
  guardarNodos(
    id: string,
    nodos: unknown[]
  ): Promise<{ ok: true } | { ok: false; error: string }>;
  /** Arranca una corrida con las mismas reglas que el botón Ejecutar. */
  ejecutar(request: RunRequest): Promise<RunOutcome>;
  /** Últimas corridas del workflow, de la más nueva a la más vieja. */
  historial(request: {
    workflowId: string;
    limite: number;
  }): Promise<HistoryPage>;
  /** Una corrida con el detalle de sus pasos; null si no es de este workflow. */
  ejecucion(
    workflowId: string,
    ejecucionId: string
  ): Promise<ExecutionDetail | null>;
};

export type McpContext = {
  organizacionId: string;
  usuarioId: string;
  repo: DatosRepo;
  workflows: WorkflowPort;
  datosHabilitado: boolean;
};

export type McpToolResult = {
  /** Contenido estructurado (se devuelve también como structuredContent). */
  contenido: Record<string, unknown>;
  /** Resumen en texto, lo que el agente lee primero. */
  texto: string;
  isError?: boolean;
};

export type McpTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (
    args: Record<string, unknown>,
    ctx: McpContext
  ) => Promise<McpToolResult>;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const ok = (
  contenido: Record<string, unknown>,
  texto: string
): McpToolResult => ({
  contenido: { ok: true, ...contenido },
  texto,
});

const fail = (
  error: string,
  extra: Record<string, unknown> = {}
): McpToolResult => ({
  contenido: { ok: false, error, ...extra },
  texto: error,
});

const requireString = (
  args: Record<string, unknown>,
  key: string
): { ok: true; value: string } | { ok: false; error: string } => {
  const value = args[key];
  if (typeof value !== "string" || value.trim() === "") {
    return { ok: false, error: `Falta "${key}" (texto).` };
  }
  return { ok: true, value: value.trim() };
};

const HISTORIAL_DEFAULT = 10;
const HISTORIAL_MAX = 50;
const PAYLOAD_MAX = 2000;

const requireNumber = (
  args: Record<string, unknown>,
  key: string
): { ok: true; value: number } | { ok: false; error: string } => {
  const value = args[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { ok: false, error: `"${key}" tiene que ser un número entero.` };
  }
  if (value < 1 || value > HISTORIAL_MAX) {
    return {
      ok: false,
      error: `"${key}" va de 1 a ${HISTORIAL_MAX}.`,
    };
  }
  return { ok: true, value };
};

/** Un payload largo se recorta: el agente pide el detalle si lo necesita. */
const recortar = (valor: unknown): unknown => {
  if (valor === undefined || valor === null) {
    return null;
  }
  const texto = JSON.stringify(valor);
  if (texto.length <= PAYLOAD_MAX) {
    return valor;
  }
  return `${texto.slice(0, PAYLOAD_MAX)}…(recortado)`;
};

const datosOff = (ctx: McpContext): McpToolResult | null =>
  ctx.datosHabilitado
    ? null
    : fail("Datos no está habilitado en esta instalación.");

const CATALOGO_TOOL: McpTool = {
  name: "catalogo_componentes",
  title: "Catálogo de componentes y acciones",
  description:
    "Devuelve el catálogo cerrado de componentes y acciones que acepta una página, con sus propiedades y límites. Leelo antes de escribir una página: cualquier componente o propiedad fuera de este catálogo se rechaza.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: () => {
    const catalog = catalogForAgent();
    return Promise.resolve(
      ok(
        { catalogo: catalog },
        `Catálogo v${SPEC_VERSION}: ${catalog.componentes.map((c) => c.tipo).join(", ")}. Acciones: ${catalog.acciones.map((a) => a.tipo).join(", ")}.`
      )
    );
  },
};

const DATOS_DEFINIR_TOOL: McpTool = {
  name: "datos_definir_campos",
  title: "Definir campos de una colección",
  description:
    'Define los campos de una colección de Datos. Formato: "nombre:tipo" separados por coma o salto de línea, tipo = texto | numero | booleano | fecha, y ":obligatorio" al final para exigirlo. Ejemplo: "sku:texto:obligatorio, stock:numero, reponer:booleano". Una colección sin campos acepta cualquier JSON; con campos, los registros se validan al guardar.',
  inputSchema: {
    type: "object",
    properties: {
      coleccion: {
        type: "string",
        description:
          "Nombre de la colección: minúsculas, números y _ (máximo 40).",
      },
      campos: {
        type: "string",
        description: 'Ejemplo: "sku:texto:obligatorio, stock:numero".',
      },
    },
    required: ["coleccion", "campos"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const result = await datosDefineFields(
      ctx.repo,
      ctx.organizacionId,
      { collection: args.coleccion, fields: args.campos },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    return ok(
      { coleccion: result.collection, campos: result.fields },
      `Colección "${result.collection}" con ${result.fields.length} campos: ${result.fields.map((f) => `${f.name}:${f.type}${f.required ? " (obligatorio)" : ""}`).join(", ")}.`
    );
  },
};

const DATOS_GUARDAR_TOOL: McpTool = {
  name: "datos_guardar",
  title: "Guardar un registro",
  description:
    "Crea o reemplaza un registro de una colección. Si la colección tiene campos definidos, el valor se valida contra ellos y lo que no coincide se rechaza.",
  inputSchema: {
    type: "object",
    properties: {
      coleccion: { type: "string" },
      clave: {
        type: "string",
        description:
          "Clave del registro: letras, números y . _ : @ - (máximo 120).",
      },
      valor: {
        type: "object",
        description: "Valor JSON del registro (máximo 16 KB).",
      },
    },
    required: ["coleccion", "clave", "valor"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const result = await datosSave(
      ctx.repo,
      ctx.organizacionId,
      { collection: args.coleccion, key: args.clave, value: args.valor },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    return ok(
      {
        coleccion: result.record.collection,
        clave: result.record.key,
        valor: result.record.value,
        actualizado: result.record.updatedAt,
      },
      `Guardado ${result.record.collection}/${result.record.key}.`
    );
  },
};

const DATOS_LISTAR_TOOL: McpTool = {
  name: "datos_listar",
  title: "Listar registros",
  description:
    "Lista los registros de una colección, del más nuevo al más viejo (máximo 200 por llamada).",
  inputSchema: {
    type: "object",
    properties: {
      coleccion: { type: "string" },
      limite: { type: "integer", minimum: 1, maximum: SPEC_LIMITS.maxRows },
    },
    required: ["coleccion"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const result = await datosList(
      ctx.repo,
      ctx.organizacionId,
      { collection: args.coleccion, limit: args.limite },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    return ok(
      {
        coleccion: args.coleccion,
        total: result.count,
        registros: result.records.map((r) => ({
          clave: r.key,
          valor: r.value,
          actualizado: r.updatedAt,
        })),
      },
      `${result.count} registro(s) en "${String(args.coleccion)}".`
    );
  },
};

const DATOS_OBTENER_TOOL: McpTool = {
  name: "datos_obtener",
  title: "Leer un registro",
  description: "Devuelve un registro puntual de una colección.",
  inputSchema: {
    type: "object",
    properties: { coleccion: { type: "string" }, clave: { type: "string" } },
    required: ["coleccion", "clave"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const result = await datosRead(
      ctx.repo,
      ctx.organizacionId,
      { collection: args.coleccion, key: args.clave },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    if (!(result.found && result.record)) {
      return fail(`No existe el registro "${String(args.clave)}".`);
    }
    return ok(
      {
        coleccion: result.record.collection,
        clave: result.record.key,
        valor: result.record.value,
        actualizado: result.record.updatedAt,
      },
      `${result.record.collection}/${result.record.key}: ${JSON.stringify(result.record.value)}`
    );
  },
};

const WORKFLOW_LISTAR_TOOL: McpTool = {
  name: "workflow_listar",
  title: "Listar workflows",
  description:
    "Lista los workflows de la empresa con su id. El id es el que usan pagina_publicar y pagina_leer.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: async (_args, ctx) => {
    const list = await ctx.workflows.listar();
    return ok(
      { workflows: list },
      list.length
        ? `${list.length} workflow(s): ${list.map((w) => `${w.nombre} (${w.id})`).join(", ")}.`
        : "La empresa no tiene workflows todavía."
    );
  },
};

const WORKFLOW_EJECUTAR_TOOL: McpTool = {
  name: "workflow_ejecutar",
  title: "Ejecutar un workflow",
  description:
    "Inicia una corrida del workflow y devuelve el id de ejecución. Aplica las mismas reglas que el botón Ejecutar: datos del disparador Manual, integraciones conectadas y, si el flujo usa Datos, el contexto de la empresa. No espera a que termine: el resultado se consulta en el historial de la app.",
  inputSchema: {
    type: "object",
    properties: {
      workflowId: { type: "string" },
      input: {
        type: "object",
        description:
          "Datos de entrada del disparador Manual (sólo las claves que declara).",
      },
    },
    required: ["workflowId"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return fail(id.error);
    }
    if (args.input !== undefined && !isRecord(args.input)) {
      return fail("input tiene que ser un objeto.");
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return fail(`No existe el workflow "${id.value}" en esta empresa.`);
    }
    const run = await ctx.workflows.ejecutar({
      workflowId: id.value,
      nodos: workflow.nodos,
      aristas: workflow.aristas,
      input: isRecord(args.input) ? args.input : {},
    });
    if (!run.ok) {
      return fail(run.error);
    }
    return ok(
      { workflowId: id.value, ejecucionId: run.ejecucionId },
      `Corrida iniciada: ${run.ejecucionId}.`
    );
  },
};

const PAGINA_PUBLICAR_TOOL: McpTool = {
  name: "pagina_publicar",
  title: "Publicar la página de un workflow",
  description:
    "Valida una especificación json-render y la publica en el nodo Frontend del workflow. Devuelve los errores con su ruta si algo no cierra, y si publica, el resumen de lo que va a ver la persona. La página queda en /frontend/<workflowId>.",
  inputSchema: {
    type: "object",
    properties: {
      workflowId: { type: "string" },
      pagina: {
        type: "object",
        description:
          '{ version: 1, titulo, acciones: [...], raiz: { tipo: "page", hijos: [...] } }',
      },
    },
    required: ["workflowId", "pagina"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return fail(id.error);
    }
    if (!isRecord(args.pagina)) {
      return fail("Falta el objeto pagina.");
    }
    const parsed = parsePageSpec(args.pagina);
    if (!parsed.ok) {
      return fail(`La página tiene ${parsed.errores.length} error(es).`, {
        errores: parsed.errores,
      });
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return fail(`No existe el workflow "${id.value}" en esta empresa.`);
    }
    const applied = applyPageSpecToNodes(workflow.nodos, parsed.spec);
    if (!applied.ok) {
      return fail(applied.error);
    }
    const saved = await ctx.workflows.guardarNodos(id.value, applied.nodes);
    if (!saved.ok) {
      return fail(saved.error);
    }
    const plan = await resolvePublishedPage(
      ctx.repo,
      ctx.organizacionId,
      parsed.spec,
      ctx.datosHabilitado
    );
    const resumen = outlinePage(plan);
    return ok(
      {
        workflowId: id.value,
        url: `/frontend/${id.value}`,
        advertencias: applied.advertencias,
        resumen,
      },
      `Página publicada en ${id.value}. ${resumen.join("\n")}${applied.advertencias.length ? `\nAdvertencias: ${applied.advertencias.join(" ")}` : ""}`
    );
  },
};

const PAGINA_LEER_TOOL: McpTool = {
  name: "pagina_leer",
  title: "Leer la página publicada",
  description:
    "Devuelve la especificación publicada de un workflow y el resumen de lo que se ve hoy con los datos reales. Sirve para verificar antes de mostrarle algo a la persona.",
  inputSchema: {
    type: "object",
    properties: { workflowId: { type: "string" } },
    required: ["workflowId"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return fail(id.error);
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return fail(`No existe el workflow "${id.value}" en esta empresa.`);
    }
    const spec = pageSpecFromNodes(workflow.nodos);
    if (!spec) {
      return ok(
        { workflowId: id.value, publicada: false },
        "El workflow no tiene una página publicada."
      );
    }
    const plan = await resolvePublishedPage(
      ctx.repo,
      ctx.organizacionId,
      spec,
      ctx.datosHabilitado
    );
    const resumen = outlinePage(plan);
    return ok(
      {
        workflowId: id.value,
        publicada: true,
        url: `/frontend/${id.value}`,
        pagina: spec,
        resumen,
      },
      resumen.join("\n")
    );
  },
};

/** Detalle de una corrida: la ejecución y sus pasos, sin payloads por paso. */
async function historialDetalle(
  ctx: McpContext,
  workflowId: string,
  ejecucionId: string
): Promise<McpToolResult> {
  const detalle = await ctx.workflows.ejecucion(workflowId, ejecucionId);
  if (!detalle) {
    return fail(`No existe la ejecución "${ejecucionId}" en ese workflow.`);
  }
  const fallidos = detalle.pasos.filter((p) => p.estado === "error");
  const pasos =
    detalle.totalPasos === detalle.pasos.length
      ? `${detalle.pasos.length} paso(s): ${detalle.pasos.map((p) => `${p.nodo} ${p.estado}`).join(", ")}.`
      : `${detalle.totalPasos} pasos; muestro ${detalle.pasos.length}.`;
  return ok(
    {
      workflowId,
      ejecucion: detalle.ejecucion,
      pasos: detalle.pasos,
      totalPasos: detalle.totalPasos,
    },
    [
      `${ejecucionId}: ${detalle.ejecucion.estado} (${detalle.ejecucion.duracionMs ?? "?"} ms).`,
      pasos,
      fallidos.length
        ? `Falló: ${fallidos.map((p) => `${p.nodo}: ${p.error ?? "sin mensaje"}`).join("; ")}`
        : "",
    ]
      .filter(Boolean)
      .join(" ")
  );
}

/** Lista corta: las últimas corridas, con el total aparte. */
async function historialLista(
  ctx: McpContext,
  workflowId: string,
  limite: number
): Promise<McpToolResult> {
  const pagina = await ctx.workflows.historial({ workflowId, limite });
  const ejecuciones = pagina.ejecuciones.map((e) => ({
    ...e,
    entrada: recortar(e.entrada),
    salida: recortar(e.salida),
  }));
  return ok(
    {
      workflowId,
      total: pagina.total,
      devueltas: ejecuciones.length,
      limite,
      ejecuciones,
    },
    pagina.total === 0
      ? "Ese workflow todavía no tiene corridas."
      : `${pagina.total} corrida(s) en total; devuelvo las últimas ${ejecuciones.length}: ${ejecuciones
          .map((e) => `${e.ejecucionId} ${e.estado}`)
          .join(", ")}.`
  );
}

const WORKFLOW_HISTORIAL_TOOL: McpTool = {
  name: "workflow_historial",
  title: "Historial de corridas de un workflow",
  description: `Devuelve las últimas corridas de un workflow (por defecto ${HISTORIAL_DEFAULT}, máximo ${HISTORIAL_MAX}) y cuántas hay en total, de la más nueva a la más vieja. Con ejecucionId devuelve esa corrida con el detalle de sus pasos. Sirve para cerrar el ciclo después de workflow_ejecutar sin abrir la app.`,
  inputSchema: {
    type: "object",
    properties: {
      workflowId: { type: "string" },
      ejecucionId: {
        type: "string",
        description:
          "Si viene, devuelve esa corrida con sus pasos en vez de la lista.",
      },
      limite: {
        type: "integer",
        minimum: 1,
        maximum: HISTORIAL_MAX,
        default: HISTORIAL_DEFAULT,
        description: `Cuántas corridas devolver (por defecto ${HISTORIAL_DEFAULT}).`,
      },
    },
    required: ["workflowId"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return fail(id.error);
    }
    const ejecucionId =
      typeof args.ejecucionId === "string" ? args.ejecucionId.trim() : "";
    if (args.ejecucionId !== undefined && !ejecucionId) {
      return fail('"ejecucionId" tiene que ser texto.');
    }
    let limite = HISTORIAL_DEFAULT;
    if (args.limite !== undefined) {
      const pedido = requireNumber(args, "limite");
      if (!pedido.ok) {
        return fail(pedido.error);
      }
      limite = pedido.value;
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return fail(`No existe el workflow "${id.value}" en esta empresa.`);
    }
    return ejecucionId
      ? historialDetalle(ctx, id.value, ejecucionId)
      : historialLista(ctx, id.value, limite);
  },
};

export const MCP_TOOLS: McpTool[] = [
  CATALOGO_TOOL,
  DATOS_DEFINIR_TOOL,
  DATOS_GUARDAR_TOOL,
  DATOS_LISTAR_TOOL,
  DATOS_OBTENER_TOOL,
  WORKFLOW_LISTAR_TOOL,
  WORKFLOW_EJECUTAR_TOOL,
  WORKFLOW_HISTORIAL_TOOL,
  PAGINA_PUBLICAR_TOOL,
  PAGINA_LEER_TOOL,
];

export function findTool(name: string): McpTool | undefined {
  return MCP_TOOLS.find((t) => t.name === name);
}

/** Definiciones para `tools/list` (sin las funciones). */
export function toolDefinitions() {
  return MCP_TOOLS.map((t) => ({
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}
