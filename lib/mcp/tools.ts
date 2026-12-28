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

import { randomUUID } from "node:crypto";
import { FRONTEND_ACCESS } from "@/lib/recursos/referencias";
import type { DatosRepo } from "../datos/core";
import {
  datosDefineFields,
  datosDelete,
  datosGetFields,
  datosList,
  datosRead,
  datosSave,
  OPS_COLLECTION,
  SCHEMA_COLLECTION,
} from "../datos/core";
import type { FlowEdge, FlowNode } from "../flow-validator";
import { validateFlow } from "../flow-validator";
import { catalogForAgent, SPEC_LIMITS, SPEC_VERSION } from "../render/catalog";
import { resolvePublishedPage } from "../render/data";
import { applyPageSpecToNodes, pageSpecFromNodes } from "../render/published";
import { outlinePage } from "../render/resolve";
import { parsePageSpec } from "../render/spec";
import {
  datosApagado,
  explicar,
  faltaDato,
  flujoInvalido,
  pasoBloqueado,
  workflowActivo,
  workflowAjeno,
  workflowConCorridas,
} from "./errors";
import { bloqueoPrincipal, bloqueosParaEjecutar } from "./guards";
import { type Alcance, faltaAlcance, tieneAlcance } from "./scopes";
import {
  catalogoEnTexto,
  PASOS_CATALOGO,
  REFERENCIAS,
  validarPasos,
} from "./steps";

const RE_DESCRIPCION_LISTA = /^\s*(list of|array of|lista de)\b/i;
const RE_PARENTESIS_CON_LETRAS = /\(([^)]*[a-zA-Z][^)]*)\)/;
const RE_TERMINA_EN_S = /s$/i;

export type WorkflowSummary = {
  id: string;
  nombre: string;
  actualizado: string;
  /** Un workflow activo escucha eventos: no se borra sin pausarlo. */
  activo: boolean;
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
  /** Crea un workflow nuevo en el proyecto, sin activarlo. */
  crear(request: {
    nombre: string;
    nodos: unknown[];
    aristas: unknown[];
  }): Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  /** Borra el workflow y sus corridas. Sólo si no está activo. */
  borrar(
    workflowId: string,
    confirmar: boolean
  ): Promise<
    | { ok: true; corridas: number }
    | { ok: false; activo?: boolean; corridas?: number; error: string }
  >;
  /** Guarda nodos y conexiones de un workflow existente, sin activarlo. */
  guardar(
    workflowId: string,
    request: { nodos: unknown[]; aristas: unknown[] }
  ): Promise<{ ok: true } | { ok: false; error: string }>;
};

export type McpContext = {
  organizacionId: string;
  /** Proyecto: manda sobre la empresa para workflows y Datos. */
  proyectoId?: string;
  usuarioId: string;
  /** Alcances de la clave. Sin permisos = clave vieja de la cuenta: todo vale. */
  permisos?: { alcances: readonly string[] };
  repo: DatosRepo;
  /**
   * Resuelve el id de una base a su colección, mirando sólo las bases de la
   * empresa. Se inyecta desde el servidor con el resolver real; en las pruebas
   * offline se resuelve contra el repo.
   */
  baseCollection?: (
    baseId: string,
    organizationId: string
  ) => Promise<string | undefined>;
  /**
   * Publica o cambia el acceso de un frontend. Es la misma función que usa el
   * PATCH de la consola: una sola lógica para las dos bocas.
   */
  frontendUpdate?: (
    frontendId: string,
    body: Record<string, unknown>,
    organizationId: string
  ) => Promise<
    | {
        ok: true;
        frontend: {
          id: string;
          nombre: string;
          slug: string | null;
          access: string;
          active: boolean;
        };
      }
    | { ok: false; status: number; error: string }
  >;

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
  ctx.datosHabilitado ? null : datosApagado();

/** null = la clave tiene el alcance; si no, el error que enseña cómo conseguirlo. */
const sinAlcance = (ctx: McpContext, alcance: Alcance): McpToolResult | null =>
  !ctx.permisos || tieneAlcance(ctx.permisos, alcance)
    ? null
    : faltaAlcance(alcance);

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
        [
          `Catálogo v${SPEC_VERSION}.`,
          "Componentes (tipo y lo que acepta cada uno):",
          ...catalog.componentes.map((c) => `- ${JSON.stringify(c)}`),
          "Acciones (tipo y parámetros):",
          ...catalog.acciones.map((a) => `- ${JSON.stringify(a)}`),
          "Cualquier componente, propiedad o acción que no esté en esta lista se rechaza al publicar.",
        ].join("\n")
      )
    );
  },
};

/**
 * La colección que piden las herramientas de Datos: por id si viene `baseId`,
 * si no por el nombre de siempre. El id manda, y un id que no es de esta
 * empresa es un error: no se cae al nombre, para no escribir en la colección
 * equivocada.
 */
async function coleccionDeArgs(
  args: { baseId?: unknown; coleccion?: unknown },
  ctx: McpContext
): Promise<
  | { ok: true; coleccion: string; baseId?: string }
  | { ok: false; error: string }
> {
  const baseId =
    typeof args.baseId === "string" && args.baseId.trim()
      ? args.baseId.trim()
      : "";
  const coleccion =
    typeof args.coleccion === "string" && args.coleccion.trim()
      ? args.coleccion.trim()
      : "";
  if (!(baseId || coleccion)) {
    return { ok: false, error: "Falta la colección o la base." };
  }
  if (baseId) {
    // El resolver real vive en lib/recursos/resolver.ts, que es server-only;
    // este módulo es puro, así que se inyecta por el contexto (como el repo).
    const resuelta = ctx.baseCollection
      ? await ctx.baseCollection(baseId, ctx.organizacionId)
      : (await ctx.repo.bases(ctx.organizacionId)).find((b) => b.id === baseId)
          ?.collection;
    if (!resuelta) {
      return { ok: false, error: "Esa base no existe en esta empresa." };
    }
    return { ok: true, coleccion: resuelta, baseId };
  }
  return { ok: true, coleccion };
}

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
      baseId: {
        type: "string",
        description:
          "Id de la base (8 a 32 alfanuméricos). Si viene, manda sobre la colección.",
      },
      campos: {
        type: "string",
        description: 'Ejemplo: "sku:texto:obligatorio, stock:numero".',
      },
    },
    required: ["campos"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const falta = sinAlcance(ctx, "datos:escribir");
    if (falta) {
      return falta;
    }
    const ref = await coleccionDeArgs(args, ctx);
    if (!ref.ok) {
      return fail(ref.error);
    }
    const result = await datosDefineFields(
      ctx.repo,
      ctx.proyectoId ?? ctx.organizacionId,
      { collection: ref.coleccion, fields: args.campos },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    const existentes = await ctx.repo.count(
      ctx.organizacionId,
      result.collection
    );
    const advertencias =
      existentes > 0
        ? [
            `los ${existentes} registro(s) que ya están en "${result.collection}" no se validan ahora contra los campos nuevos: si alguno no cumple (falta un obligatorio o un tipo no coincide), la próxima escritura sobre ese registro se va a rechazar. Revisalos con datos_listar y corregilos con datos_guardar.`,
          ]
        : [];
    return ok(
      {
        coleccion: result.collection,
        campos: result.fields,
        registrosExistentes: existentes,
        advertencias,
      },
      `Colección "${result.collection}" con ${result.fields.length} campos: ${result.fields.map((f) => `${f.name}:${f.type}${f.required ? " (obligatorio)" : ""}`).join(", ")}.${avisoTexto(advertencias)}`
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
      baseId: {
        type: "string",
        description:
          "Id de la base (8 a 32 alfanuméricos). Si viene, manda sobre la colección.",
      },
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
    required: ["clave", "valor"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const falta = sinAlcance(ctx, "datos:escribir");
    if (falta) {
      return falta;
    }
    const ref = await coleccionDeArgs(args, ctx);
    if (!ref.ok) {
      return fail(ref.error);
    }
    const result = await datosSave(
      ctx.repo,
      ctx.proyectoId ?? ctx.organizacionId,
      { collection: ref.coleccion, key: args.clave, value: args.valor },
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
        // Mismo dato con el nombre que usa el paso Datos del workflow
        // (record.value): una referencia {{@paso:Etiqueta.record.value...}}
        // sirve igual que lo que devuelve esta herramienta.
        record: {
          collection: result.record.collection,
          key: result.record.key,
          value: result.record.value,
        },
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
    'Lista los registros de una colección, del más nuevo al más viejo (máximo 200 por llamada). Devuelve el listado dos veces con el mismo contenido: "registros" (clave/valor) y "records" (key/value), que es el nombre que usa el paso Datos del workflow; usá el que te sirva para copiar la referencia {{@...}} sin traducirla.',
  inputSchema: {
    type: "object",
    properties: {
      coleccion: { type: "string" },
      baseId: {
        type: "string",
        description:
          "Id de la base (8 a 32 alfanuméricos). Si viene, manda sobre la colección.",
      },
      limite: { type: "integer", minimum: 1, maximum: SPEC_LIMITS.maxRows },
    },
    required: [],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const falta = sinAlcance(ctx, "datos:leer");
    if (falta) {
      return falta;
    }
    const ref = await coleccionDeArgs(args, ctx);
    if (!ref.ok) {
      return fail(ref.error);
    }
    const result = await datosList(
      ctx.repo,
      ctx.proyectoId ?? ctx.organizacionId,
      { collection: ref.coleccion, limit: args.limite },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    const camposDefinidos = await datosGetFields(
      ctx.repo,
      ctx.organizacionId,
      String(ref.coleccion)
    );
    const existe = result.count > 0 || (camposDefinidos?.length ?? 0) > 0;
    return ok(
      {
        coleccion: ref.coleccion,
        existe,
        total: result.count,
        registros: result.records.map((r) => ({
          clave: r.key,
          valor: r.value,
          actualizado: r.updatedAt,
        })),
        // El mismo listado con los nombres del motor (el paso Datos devuelve
        // "records" con "key"/"value"): sirve para copiar una referencia tal
        // cual en vez de traducirla a mano.
        records: result.records.map((r) => ({
          key: r.key,
          value: r.value,
          updatedAt: r.updatedAt,
        })),
      },
      existe
        ? `${result.count} registro(s) en "${String(ref.coleccion)}".`
        : `La colección "${String(ref.coleccion)}" no existe en este proyecto: no tiene registros ni campos definidos. Se crea sola al guardar el primer registro con datos_guardar.`
    );
  },
};

const DATOS_OBTENER_TOOL: McpTool = {
  name: "datos_obtener",
  title: "Leer un registro",
  description:
    'Devuelve un registro puntual de una colección: "valor" y también "record.value", el nombre que usa el paso Datos del workflow.',
  inputSchema: {
    type: "object",
    properties: {
      coleccion: { type: "string" },
      baseId: {
        type: "string",
        description:
          "Id de la base (8 a 32 alfanuméricos). Si viene, manda sobre la colección.",
      },
      clave: { type: "string" },
    },
    required: ["clave"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const falta = sinAlcance(ctx, "datos:leer");
    if (falta) {
      return falta;
    }
    const ref = await coleccionDeArgs(args, ctx);
    if (!ref.ok) {
      return fail(ref.error);
    }
    const result = await datosRead(
      ctx.repo,
      ctx.proyectoId ?? ctx.organizacionId,
      { collection: ref.coleccion, key: args.clave },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    if (!(result.found && result.record)) {
      return explicar({
        error: `No existe el registro "${String(args.clave)}" en "${String(ref.coleccion)}".`,
        comoSeguir:
          "Listá la colección con datos_listar para ver qué claves hay, o guardalo con datos_guardar.",
        donde:
          "En la app, el workflow, el nodo Frontend o la colección de Datos.",
      });
    }
    return ok(
      {
        coleccion: result.record.collection,
        clave: result.record.key,
        valor: result.record.value,
        // Nombre del motor (paso Datos, operación "read"): record.value.
        record: {
          collection: result.record.collection,
          key: result.record.key,
          value: result.record.value,
        },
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
    "Lista los workflows del proyecto con su id. El id es el que usan workflow_obtener, workflow_editar, workflow_ejecutar y pagina_armar.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: async (_args, ctx) => {
    const falta = sinAlcance(ctx, "workflows:leer");
    if (falta) {
      return falta;
    }
    const list = await ctx.workflows.listar();
    return ok(
      { workflows: list },
      list.length
        ? `${list.length} workflow(s): ${list.map((w) => `${w.nombre} (${w.id})`).join(", ")}.`
        : "El proyecto no tiene workflows todavía. Creá el primero con workflow_crear."
    );
  },
};

const WORKFLOW_EJECUTAR_TOOL: McpTool = {
  name: "workflow_ejecutar",
  title: "Ejecutar un workflow",
  description:
    "Inicia una corrida del workflow y devuelve el id de ejecución. Aplica las mismas reglas que el botón Ejecutar: datos del disparador Manual, integraciones conectadas y, si el flujo usa Datos, el contexto del proyecto. No espera a que termine: el resultado se consulta con workflow_historial. No ejecuta workflows con pasos de pago ni con pasos contra servicios externos: esos los corre una persona.",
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
      return faltaDato(
        "workflowId",
        'workflow_ejecutar { "workflowId": "wf_..." }'
      );
    }
    if (args.input !== undefined && !isRecord(args.input)) {
      return explicar({
        error: '"input" tiene que ser un objeto.',
        comoSeguir:
          'Mandalo así: { "input": { "email": "a@b.com" } }. Si el disparador no pide datos, omitilo.',
      });
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return workflowAjeno(id.value);
    }
    const falta = sinAlcance(ctx, "corridas:ejecutar");
    if (falta) {
      return falta;
    }
    const bloqueos = bloqueosParaEjecutar(workflow.nodos);
    const principal = bloqueoPrincipal(bloqueos);
    if (principal) {
      return pasoBloqueado(principal);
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
      `Corrida iniciada: ${run.ejecucionId}. Consultá el resultado con workflow_historial { "workflowId": "${id.value}", "ejecucionId": "${run.ejecucionId}" }.`
    );
  },
};

const PAGINA_ARMAR_TOOL: McpTool = {
  name: "pagina_armar",
  title: "Armar la página de un workflow",
  description:
    "Valida una especificación json-render y la guarda en el nodo Frontend del workflow. No la publica en una URL: eso es pagina_publicar. Devuelve los errores con su ruta si algo no cierra, y si guarda, el resumen de lo que va a ver la persona.",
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
    const falta = sinAlcance(ctx, "pagina:escribir");
    if (falta) {
      return falta;
    }
    const parsed = parsePageSpec(args.pagina);
    if (!parsed.ok) {
      return fail(`La página tiene ${parsed.errores.length} error(es).`, {
        errores: parsed.errores,
      });
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return workflowAjeno(id.value);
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
      ctx.proyectoId ?? ctx.organizacionId,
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

const PAGINA_PUBLICAR_TOOL: McpTool = {
  name: "pagina_publicar",
  title: "Publicar la página en una URL",
  description:
    "Publica la página de un frontend en su URL propia, o cambia quién puede verla. Devuelve el slug y la URL. Con publicar:false la apaga pero conserva el slug, así el link es el mismo cuando se vuelve a publicar.",
  inputSchema: {
    type: "object",
    properties: {
      workflowId: {
        type: "string",
        description: "El workflow que corren los botones de la página.",
      },
      frontendId: { type: "string" },
      access: {
        type: "string",
        enum: ["publico", "clave", "miembros"],
        description:
          "publico: cualquiera con el link. clave: pide una clave. miembros: sólo la empresa.",
      },
      clave: {
        type: "string",
        description:
          "Clave de 6 caracteres o más. Obligatoria si el acceso es con clave.",
      },
      publicar: {
        type: "boolean",
        description:
          "true publica, false despublica. Sin esto sólo cambia el acceso.",
      },
    },
    required: ["workflowId", "frontendId"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return faltaDato(
        "workflowId",
        'pagina_publicar { "workflowId": "wf_...", "frontendId": "..." }'
      );
    }
    const frontend = requireString(args, "frontendId");
    if (!frontend.ok) {
      return faltaDato(
        "frontendId",
        'pagina_publicar { "workflowId": "wf_...", "frontendId": "..." }'
      );
    }
    const falta = sinAlcance(ctx, "pagina:escribir");
    if (falta) {
      return falta;
    }
    if (!ctx.frontendUpdate) {
      return fail("Publicar no está disponible en este servidor.");
    }
    const access =
      typeof args.access === "string" ? args.access.trim() : undefined;
    if (access !== undefined && !FRONTEND_ACCESS.includes(access as never)) {
      return fail('access tiene que ser "publico", "clave" o "miembros".');
    }
    const clave = typeof args.clave === "string" ? args.clave.trim() : "";
    if (access === "clave" && clave.length < 6) {
      return fail("Para el acceso con clave, escribí una clave de 6 o más.");
    }

    const resultado = await ctx.frontendUpdate(
      frontend.value,
      {
        workflowId: id.value,
        ...(access !== undefined ? { access } : {}),
        ...(clave ? { clave } : {}),
        ...(args.publicar !== undefined
          ? { publicar: args.publicar === true }
          : {}),
      },
      ctx.organizacionId
    );
    if (!resultado.ok) {
      return fail(resultado.error);
    }
    const { frontend: fila } = resultado;
    return ok(
      {
        frontendId: fila.id,
        slug: fila.slug,
        url: fila.slug ? `/f/${fila.slug}` : null,
        access: fila.access,
        publicado: fila.active,
      },
      fila.active && fila.slug
        ? `Publicada en /f/${fila.slug} (acceso ${fila.access}).`
        : "La página quedó despublicada; el slug se conserva para cuando la vuelvas a publicar."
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
      return workflowAjeno(id.value);
    }
    const falta = sinAlcance(ctx, "workflows:leer");
    if (falta) {
      return falta;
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
      ctx.proyectoId ?? ctx.organizacionId,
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
      return workflowAjeno(id.value);
    }
    const falta = sinAlcance(ctx, "workflows:leer");
    if (falta) {
      return falta;
    }
    return ejecucionId
      ? historialDetalle(ctx, id.value, ejecucionId)
      : historialLista(ctx, id.value, limite);
  },
};

/** Resumen legible de un workflow: qué pasos tiene y si un agente puede correrlo. */
function resumenFlujo(
  nodos: unknown[],
  aristas: unknown[]
): {
  pasos: { id: string; etiqueta: string; tipo: string; accion: string }[];
  conexiones: number;
} {
  const pasos = (Array.isArray(nodos) ? nodos : []).map((crudo, i) => {
    const nodo = (crudo ?? {}) as {
      id?: unknown;
      type?: unknown;
      data?: {
        label?: unknown;
        type?: unknown;
        config?: { actionType?: unknown; triggerType?: unknown };
      };
    };
    const accion = accionDeNodo(nodo);
    return {
      id: typeof nodo.id === "string" ? nodo.id : `nodo-${i + 1}`,
      etiqueta:
        typeof nodo.data?.label === "string" && nodo.data.label.trim()
          ? nodo.data.label.trim()
          : `paso ${i + 1}`,
      tipo: typeof nodo.type === "string" ? nodo.type : "action",
      accion,
    };
  });
  return { pasos, conexiones: Array.isArray(aristas) ? aristas.length : 0 };
}

/** Los nodos que llegan de un agente pueden no traer data.type (el editor siempre lo pone). */
const normalizarNodos = (nodos: unknown[]): unknown[] =>
  nodos.map((crudo) => {
    const nodo = (crudo ?? {}) as Record<string, unknown>;
    const data = (nodo.data ?? {}) as Record<string, unknown>;
    return { ...nodo, data: { ...data, type: data.type ?? nodo.type } };
  });

const disparadorManual = () => ({
  id: randomUUID(),
  type: "trigger" as const,
  position: { x: 0, y: 0 },
  data: {
    label: "Ejecutar manualmente",
    description: "",
    type: "trigger" as const,
    config: { triggerType: "Manual" },
    status: "idle" as const,
  },
});

const WORKFLOW_OBTENER_TOOL: McpTool = {
  name: "workflow_obtener",
  title: "Leer un workflow completo",
  description:
    "Devuelve los nodos y las conexiones de un workflow tal como están guardados, un resumen legible de los pasos y si un agente puede correrlo. Leelo antes de editarlo: workflow_editar reemplaza el grafo entero.",
  inputSchema: {
    type: "object",
    properties: { workflowId: { type: "string" } },
    required: ["workflowId"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return faltaDato(
        "workflowId",
        'workflow_obtener { "workflowId": "wf_..." }'
      );
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return workflowAjeno(id.value);
    }
    const falta = sinAlcance(ctx, "workflows:leer");
    if (falta) {
      return falta;
    }
    const resumen = resumenFlujo(workflow.nodos, workflow.aristas);
    const bloqueos = bloqueosParaEjecutar(workflow.nodos);
    const pasos = resumen.pasos
      .map((p) => `${p.etiqueta}${p.accion ? ` (${p.accion})` : ""}`)
      .join(" → ");
    return ok(
      {
        workflowId: workflow.id,
        nombre: workflow.nombre,
        actualizado: workflow.actualizado,
        nodos: workflow.nodos,
        aristas: workflow.aristas,
        resumen,
        puedeEjecutarAgente: bloqueos.length === 0,
        bloqueos,
      },
      `${workflow.nombre} (${workflow.id}): ${resumen.pasos.length} paso(s): ${pasos || "sin pasos"}. ${
        bloqueos.length
          ? `Un agente no puede ejecutarlo: ${bloqueos.map((b) => `${b.nodo} (${b.accion})`).join(", ")}.`
          : "Un agente puede ejecutarlo."
      }`
    );
  },
};

const WORKFLOW_CREAR_TOOL: McpTool = {
  name: "workflow_crear",
  title: "Crear un workflow",
  description:
    "Crea un workflow nuevo en el proyecto y lo guarda como borrador (no queda activo). Sin nodos, arranca con un disparador Manual. Con nodos, se validan con el mismo validador del editor antes de guardar. Devuelve el id que usan las demás herramientas.",
  inputSchema: {
    type: "object",
    properties: {
      nombre: { type: "string", description: "Nombre visible del workflow." },
      nodos: {
        type: "array",
        description:
          "Nodos del workflow. Cada uno: { id, type: 'trigger'|'action', position, data: { label, type, config } }.",
        items: { type: "object" },
      },
      aristas: {
        type: "array",
        description: "Conexiones: { id, source, target }.",
        items: { type: "object" },
      },
    },
    required: ["nombre"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const falta = sinAlcance(ctx, "workflows:escribir");
    if (falta) {
      return falta;
    }
    const nombre = requireString(args, "nombre");
    if (!nombre.ok) {
      return faltaDato(
        "nombre",
        'workflow_crear { "nombre": "Reponer stock" }'
      );
    }
    if (args.nodos !== undefined && !Array.isArray(args.nodos)) {
      return explicar({
        error: '"nodos" tiene que ser una lista.',
        comoSeguir:
          "Mandá una lista de nodos, o omitilo y arranco con un disparador Manual.",
      });
    }
    if (args.aristas !== undefined && !Array.isArray(args.aristas)) {
      return explicar({
        error: '"aristas" tiene que ser una lista.',
        comoSeguir:
          'Mandá una lista de conexiones { "id", "source", "target" }, o omitila.',
      });
    }
    const nodos = normalizarNodos(
      Array.isArray(args.nodos) && args.nodos.length > 0
        ? args.nodos
        : [disparadorManual()]
    );
    const aristas = Array.isArray(args.aristas) ? args.aristas : [];
    const errores = validateFlow(
      nodos as FlowNode[],
      aristas as FlowEdge[],
      {},
      undefined,
      {
        actionListFields: await camposListaDeIntegraciones(),
      }
    );
    const pasos = validarPasos(nodos, {
      integracionesConocidas: await accionesDeIntegracion(),
      permitirIntegracionesDesconocidas: args.confirmar === true,
    });
    if (errores.length > 0 || pasos.errores.length > 0) {
      return flujoInvalido([...errores, ...pasos.errores]);
    }
    const created = await ctx.workflows.crear({
      nombre: nombre.value,
      nodos: normalizarOperaciones(nodos),
      aristas,
    });
    if (!created.ok) {
      return fail(created.error);
    }
    const resumen = resumenFlujo(nodos, aristas);
    return ok(
      {
        workflowId: created.id,
        nombre: nombre.value,
        borrador: true,
        resumen,
        advertencias: pasos.advertencias,
        url: `/workflows/${created.id}`,
      },
      `Creado "${nombre.value}" (${created.id}) como borrador, con ${resumen.pasos.length} paso(s). No queda activo: la persona lo revisa en /workflows/${created.id} y lo activa cuando quiere.${avisoTexto(pasos.advertencias)}`
    );
  },
};

const WORKFLOW_EDITAR_TOOL: McpTool = {
  name: "workflow_editar",
  title: "Editar los pasos de un workflow",
  description:
    "Reemplaza los nodos y las conexiones de un workflow existente. Pasa por el mismo validador del editor: si algo no cierra, no guarda y devuelve los errores con el nodo. No activa ni desactiva el workflow, y no toca sus corridas. Para un cambio chico, leé primero con workflow_obtener y mandá el grafo completo con el cambio.",
  inputSchema: {
    type: "object",
    properties: {
      workflowId: { type: "string" },
      nodos: { type: "array", items: { type: "object" } },
      aristas: { type: "array", items: { type: "object" } },
      confirmar: {
        type: "boolean",
        description:
          "Sólo para guardar a sabiendas una integración que no existe en la instalación. Sin esto, se rechaza.",
      },
    },
    required: ["workflowId", "nodos", "aristas"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return faltaDato(
        "workflowId",
        'workflow_editar { "workflowId": "wf_...", "nodos": [], "aristas": [] }'
      );
    }
    const falta = sinAlcance(ctx, "workflows:escribir");
    if (falta) {
      return falta;
    }
    if (!(Array.isArray(args.nodos) && Array.isArray(args.aristas))) {
      return explicar({
        error: '"nodos" y "aristas" tienen que ser listas.',
        comoSeguir:
          "workflow_editar reemplaza el grafo entero: mandá los nodos y las conexiones completos, no sólo lo que cambia. Los sacás de workflow_obtener.",
      });
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return workflowAjeno(id.value);
    }
    const nodos = normalizarNodos(args.nodos);
    const errores = validateFlow(
      nodos as FlowNode[],
      args.aristas as FlowEdge[],
      {},
      undefined,
      {
        actionListFields: await camposListaDeIntegraciones(),
      }
    );
    const pasos = validarPasos(nodos, {
      integracionesConocidas: await accionesDeIntegracion(),
      permitirIntegracionesDesconocidas: args.confirmar === true,
    });
    if (errores.length > 0 || pasos.errores.length > 0) {
      return flujoInvalido([...errores, ...pasos.errores]);
    }
    const paginaPrevia = pageSpecFromNodes(workflow.nodos);
    const paginaNueva = pageSpecFromNodes(nodos);
    const advertencias = [...pasos.advertencias];
    if (paginaPrevia && !paginaNueva) {
      advertencias.push(
        "este guardado deja el workflow sin la página publicada: el grafo nuevo no tiene el paso Frontend con su página, así que la página que estaba publicada se pierde. Se vuelve a publicar con pagina_armar."
      );
    }
    const saved = await ctx.workflows.guardar(id.value, {
      nodos: normalizarOperaciones(nodos),
      aristas: args.aristas,
    });
    if (!saved.ok) {
      return fail(saved.error);
    }
    const resumen = resumenFlujo(nodos, args.aristas);
    const bloqueos = bloqueosParaEjecutar(nodos);
    return ok(
      {
        workflowId: id.value,
        guardado: true,
        resumen,
        puedeEjecutarAgente: bloqueos.length === 0,
        bloqueos,
        advertencias,
      },
      `Guardado ${workflow.nombre} (${id.value}) con ${resumen.pasos.length} paso(s) y ${resumen.conexiones} conexión(es). ${
        bloqueos.length
          ? `Un agente no puede ejecutarlo: ${bloqueos.map((b) => `${b.nodo} (${b.accion})`).join(", ")}.`
          : "Un agente puede ejecutarlo."
      }${avisoTexto(advertencias)}`
    );
  },
};

const DATOS_BORRAR_TOOL: McpTool = {
  name: "datos_borrar",
  title: "Borrar un registro",
  description:
    "Borra un registro de una colección. Devuelve si existía. No borra la colección ni sus campos: para eso se cambian los campos con datos_definir_campos.",
  inputSchema: {
    type: "object",
    properties: {
      coleccion: { type: "string" },
      baseId: {
        type: "string",
        description:
          "Id de la base (8 a 32 alfanuméricos). Si viene, manda sobre la colección.",
      },
      clave: { type: "string" },
    },
    required: ["clave"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const falta = sinAlcance(ctx, "datos:escribir");
    if (falta) {
      return falta;
    }
    const ref = await coleccionDeArgs(args, ctx);
    if (!ref.ok) {
      return fail(ref.error);
    }
    const result = await datosDelete(
      ctx.repo,
      ctx.proyectoId ?? ctx.organizacionId,
      { collection: ref.coleccion, key: args.clave },
      ctx.datosHabilitado
    );
    if (!result.success) {
      return fail(result.error);
    }
    if (!result.borrado) {
      return explicar({
        error: `No existía el registro "${String(args.clave)}" en "${String(ref.coleccion)}".`,
        comoSeguir:
          "Nada que borrar. Si querés confirmar, listá con datos_listar.",
      });
    }
    return ok(
      {
        coleccion: String(ref.coleccion),
        clave: String(args.clave),
        borrado: true,
      },
      `Borrado ${String(ref.coleccion)}/${String(args.clave)}.`
    );
  },
};

const WORKFLOW_BORRAR_TOOL: McpTool = {
  name: "workflow_borrar",
  title: "Borrar un workflow",
  description:
    "Borra un workflow del proyecto. Sólo borra borradores o workflows pausados: uno activo se pausa primero y se avisa. Si tiene corridas guardadas, la primera llamada dice cuántas y pide confirmar; con confirmar: true borra el workflow y sus corridas.",
  inputSchema: {
    type: "object",
    properties: {
      workflowId: { type: "string" },
      confirmar: {
        type: "boolean",
        description:
          "Sólo hace falta cuando el workflow tiene corridas guardadas.",
      },
    },
    required: ["workflowId"],
    additionalProperties: false,
  },
  handler: async (args, ctx) => {
    const falta = sinAlcance(ctx, "workflows:borrar");
    if (falta) {
      return falta;
    }
    const id = requireString(args, "workflowId");
    if (!id.ok) {
      return faltaDato(
        "workflowId",
        'workflow_borrar { "workflowId": "wf_..." }'
      );
    }
    const workflow = await ctx.workflows.obtener(id.value);
    if (!workflow) {
      return workflowAjeno(id.value);
    }
    if (workflow.activo) {
      return workflowActivo(workflow.nombre, workflow.id);
    }
    const borrado = await ctx.workflows.borrar(
      id.value,
      args.confirmar === true
    );
    if (!borrado.ok) {
      if (borrado.activo) {
        return workflowActivo(workflow.nombre, workflow.id);
      }
      if (borrado.corridas !== undefined && borrado.corridas > 0) {
        return workflowConCorridas(workflow.nombre, borrado.corridas);
      }
      return fail(borrado.error);
    }
    return ok(
      { workflowId: id.value, borrado: true, corridas: borrado.corridas },
      `Borrado "${workflow.nombre}" (${id.value})${
        borrado.corridas
          ? ` y sus ${borrado.corridas} corrida(s)`
          : ", no tenía corridas"
      }.`
    );
  },
};

/** Lo que el catálogo necesita de cada plugin, sin arrastrar íconos ni React. */
export type IntegracionLite = {
  integracion: string;
  nombre: string;
  descripcion: string;
  acciones: {
    actionType: string;
    nombre: string;
    descripcion: string;
    parametros: {
      nombre: string;
      etiqueta: string;
      tipo: string;
      obligatorio: boolean;
      detalle: string;
    }[];
    devuelve: string[];
    /** Campos de salida que el plugin declara como lista. */
    listas: string[];
  }[];
};

let cacheIntegraciones: IntegracionLite[] | null = null;

/**
 * Los plugins documentan la referencia vieja "{{Etiqueta.campo}}" en sus
 * placeholders. El motor sólo resuelve "{{@id:Etiqueta.campo}}", así que no la
 * repetimos: sería una trampa.
 */
function sanearPlaceholder(texto: string): string {
  if (!texto.includes("{{")) {
    return texto;
  }
  return texto.replace(
    /\{\{(?!@)([^}]+)\}\}/g,
    (_m, dentro: string) => `{{@id:${dentro.trim()}}}`
  );
}

/**
 * Carga el registro de integraciones en el momento (import dinámico): el
 * registro vive en `plugins/` y arrastra íconos de React, así que no conviene
 * que entre al grafo del servidor MCP salvo cuando hace falta.
 */
export async function cargarIntegraciones(): Promise<IntegracionLite[]> {
  if (cacheIntegraciones) {
    return cacheIntegraciones;
  }
  try {
    const mod = await import("../../plugins");
    const plugins = mod.getAllIntegrations() as {
      type: string;
      label: string;
      description?: string;
      actions: {
        slug: string;
        label: string;
        description?: string;
        configFields?: {
          key: string;
          label: string;
          type: string;
          required?: boolean;
          helpText?: string;
          placeholder?: string;
        }[];
        outputFields?: { field: string; description: string }[];
      }[];
    }[];
    cacheIntegraciones = plugins.map((p) => ({
      integracion: p.type,
      nombre: p.label,
      descripcion: p.description ?? "",
      acciones: p.actions.map((a) => ({
        actionType: `${p.type}/${a.slug}`,
        nombre: a.label,
        descripcion: a.description ?? "",
        parametros: (a.configFields ?? [])
          .filter((f) => typeof f.key === "string" && f.key.length > 0)
          .map((f) => ({
            nombre: f.key,
            etiqueta: f.label,
            tipo: f.type,
            obligatorio: f.required === true,
            detalle: sanearPlaceholder(f.helpText ?? f.placeholder ?? ""),
          })),
        devuelve: (a.outputFields ?? []).map(
          (o) => `${o.field}: ${o.description}`
        ),
        listas: (a.outputFields ?? [])
          .filter((o) => {
            const desc = o.description ?? "";
            if (RE_DESCRIPCION_LISTA.test(desc)) {
              return true;
            }
            const items = RE_PARENTESIS_CON_LETRAS.exec(desc);
            return Boolean(items) && RE_TERMINA_EN_S.test(o.field);
          })
          .map((o) => o.field),
      })),
    }));
  } catch {
    cacheIntegraciones = [];
  }
  return cacheIntegraciones;
}

/** Acciones de integración que existen, con sus parámetros obligatorios. */
async function accionesDeIntegracion(): Promise<
  Map<string, { requeridos: string[] }> | undefined
> {
  const integraciones = await cargarIntegraciones();
  if (integraciones.length === 0) {
    return;
  }
  const mapa = new Map<string, { requeridos: string[] }>();
  for (const i of integraciones) {
    for (const a of i.acciones) {
      mapa.set(a.actionType, {
        requeridos: a.parametros
          .filter((p) => p.obligatorio)
          .map((p) => p.nombre),
      });
    }
  }
  return mapa;
}

/**
 * Campos de salida que cada integración declara como lista, para que el
 * validador no adivine por el nombre del campo. Se arma con la misma carga
 * diferida del registro que usa el catálogo.
 */
async function camposListaDeIntegraciones(): Promise<Record<string, string[]>> {
  const integraciones = await cargarIntegraciones();
  const mapa: Record<string, string[]> = {};
  for (const i of integraciones) {
    for (const a of i.acciones) {
      if (a.listas.length > 0) {
        mapa[a.actionType] = a.listas;
      }
    }
  }
  return mapa;
}

/** Texto del catálogo de integraciones. */
export function integracionesEnTexto(integraciones: IntegracionLite[]): string {
  const lineas: string[] = [];
  for (const i of integraciones) {
    lineas.push(`${i.integracion} (${i.nombre}): ${i.descripcion}`.trim());
    for (const a of i.acciones) {
      const params = a.parametros
        .map(
          (p) => `${p.nombre}:${p.tipo}${p.obligatorio ? " (obligatorio)" : ""}`
        )
        .join(", ");
      lineas.push(
        `  - ${a.actionType}: ${a.descripcion || a.nombre}.${params ? ` Parámetros: ${params}.` : " Sin parámetros."}${
          a.devuelve.length ? ` Devuelve: ${a.devuelve.join("; ")}.` : ""
        }`
      );
    }
  }
  lineas.push(
    "Para usarlas, el paso lleva config.actionType con ese id. Los parámetros son las claves de config (emailTo, emailSubject, emailBody en resend/send-email). Un agente lo arma; la corrida la dispara una persona."
  );
  lineas.push(REFERENCIAS);
  return lineas.join("\n");
}

/**
 * El campo `operations` de "aplicar cambios juntos" se guarda SIEMPRE como el
 * texto JSON que espera el motor: `processTemplates` sólo resuelve las
 * referencias {{@...}} dentro de valores de texto, así que si quedara como
 * lista las referencias de adentro no se resolverían y el paso fallaría.
 * Si llega como lista, se serializa acá para que lo releído sea siempre igual.
 */
export function normalizarOperaciones(nodos: unknown[]): unknown[] {
  return (nodos as Record<string, unknown>[]).map((nodo) => {
    const data = nodo?.data as Record<string, unknown> | undefined;
    const config = data?.config as Record<string, unknown> | undefined;
    if (!(config && Array.isArray(config.operations))) {
      return nodo;
    }
    return {
      ...nodo,
      data: {
        ...data,
        config: { ...config, operations: JSON.stringify(config.operations) },
      },
    };
  });
}

/** Cierre del texto cuando algo no se pudo validar: nunca decir que está listo. */
function avisoTexto(advertencias: string[]): string {
  if (advertencias.length === 0) {
    return "";
  }
  return ` Ojo: ${advertencias.join(" ")} Revisalo en el editor antes de activarlo.`;
}

const PASOS_TOOL: McpTool = {
  name: "pasos_catalogo",
  title: "Catálogo de pasos",
  description:
    "Devuelve los pasos que existen (actionType), sus operaciones, los parámetros de cada una con su tipo, qué devuelve cada paso y cuáles puede correr un agente. Leelo antes de armar un workflow: lo que no está acá se rechaza, y para restar se usa add con amount negativo.",
  inputSchema: {
    type: "object",
    properties: {
      accion: {
        type: "string",
        description: "Opcional: un actionType para ver sólo ese paso.",
      },
    },
    additionalProperties: false,
  },
  handler: (args) => {
    const pedida = typeof args.accion === "string" ? args.accion.trim() : "";
    const pasos = pedida
      ? PASOS_CATALOGO.filter(
          (p) => p.actionType.toLowerCase() === pedida.toLowerCase()
        )
      : PASOS_CATALOGO;
    if (pasos.length === 0) {
      return Promise.resolve(
        explicar({
          error: `No existe el paso "${pedida}".`,
          comoSeguir: `Los que existen: ${PASOS_CATALOGO.map((p) => p.actionType).join(", ")}.`,
        })
      );
    }
    const texto =
      pasos.length === PASOS_CATALOGO.length
        ? catalogoEnTexto()
        : catalogoEnTexto()
            .split("\n\n")
            .filter(
              (bloque, i) =>
                i === 0 || pasos.some((p) => bloque.startsWith(p.actionType))
            )
            .join("\n\n");
    return Promise.resolve(ok({ pasos, catalogo: texto }, texto));
  },
};

const DATOS_COLECCIONES_TOOL: McpTool = {
  name: "datos_colecciones",
  title: "Listar colecciones",
  description:
    "Lista las bases y colecciones de Datos del proyecto, con su id, su nombre visible, cuántos registros tiene cada una y los campos definidos si los tiene. Incluye las bases recién creadas, que todavía no tienen registros.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: async (_args, ctx) => {
    const off = datosOff(ctx);
    if (off) {
      return off;
    }
    const falta = sinAlcance(ctx, "datos:leer");
    if (falta) {
      return falta;
    }
    // Unión de bases y colecciones con registros: una base recién creada no
    // tiene registros, así que no aparece en collections() y se perdía.
    const [todas, bases] = await Promise.all([
      ctx.repo.collections(ctx.organizacionId),
      ctx.repo.bases(ctx.organizacionId),
    ]);
    const visibles = todas.filter(
      (c) =>
        c.collection !== SCHEMA_COLLECTION && c.collection !== OPS_COLLECTION
    );
    const cantidades = new Map(visibles.map((c) => [c.collection, c.count]));
    const porColeccion = new Map<
      string,
      { id: string | null; nombre: string | null }
    >();
    for (const base of bases) {
      porColeccion.set(base.collection, { id: base.id, nombre: base.name });
      if (!cantidades.has(base.collection)) {
        cantidades.set(base.collection, 0);
      }
    }
    const claves = [...cantidades.keys()].sort();
    const colecciones: {
      id: string | null;
      nombre: string | null;
      clave: string;
      coleccion: string;
      cantidad: number;
      campos: { name: string }[];
    }[] = [];
    for (const clave of claves) {
      const campos = await datosGetFields(ctx.repo, ctx.organizacionId, clave);
      const base = porColeccion.get(clave);
      colecciones.push({
        id: base?.id ?? null,
        nombre: base?.nombre ?? null,
        clave,
        // "coleccion" se mantiene por compatibilidad: es la clave de siempre.
        coleccion: clave,
        // "cantidad" y no "registros": en datos_listar "registros" es la lista,
        // y el mismo nombre para la lista y para el total confundía.
        cantidad: cantidades.get(clave) ?? 0,
        campos: campos ?? [],
      });
    }
    return ok(
      { colecciones, total: colecciones.length },
      colecciones.length === 0
        ? "El proyecto no tiene colecciones con registros todavía. La primera se crea sola al guardar con datos_guardar."
        : `${colecciones.length} colección(es): ${colecciones
            .map(
              (c) =>
                `${c.coleccion} (${c.cantidad} registro(s)${c.campos.length ? `, campos: ${c.campos.map((f) => f.name).join("/")}` : ", sin campos definidos"})`
            )
            .join("; ")}.`
    );
  },
};

const INTEGRACIONES_TOOL: McpTool = {
  name: "integraciones_catalogo",
  title: "Catálogo de integraciones",
  description:
    'Devuelve las integraciones conectables y las acciones de cada una, con sus parámetros y qué devuelve. El actionType de una acción es "servicio/accion" (por ejemplo resend/send-email). Un agente puede armar estos pasos pero no correrlos: la corrida la dispara una persona.',
  inputSchema: {
    type: "object",
    properties: {
      integracion: {
        type: "string",
        description:
          "Opcional: el servicio (resend, slack, mercadopago...) para ver sólo ese.",
      },
    },
    additionalProperties: false,
  },
  handler: async (args) => {
    const pedida =
      typeof args.integracion === "string"
        ? args.integracion.trim().toLowerCase()
        : "";
    const todas = await cargarIntegraciones();
    if (todas.length === 0) {
      return explicar({
        error:
          "El catálogo de integraciones no está disponible en esta instalación.",
        comoSeguir:
          "Se puede seguir armando el workflow con los pasos de pasos_catalogo; las integraciones se conectan en la app, Connections.",
        donde: "En la app, Connections.",
      });
    }
    const integraciones = pedida
      ? todas.filter((i) => i.integracion.toLowerCase() === pedida)
      : todas;
    if (integraciones.length === 0) {
      return explicar({
        error: `No hay ninguna integración "${pedida}" en esta instalación.`,
        comoSeguir: `Las que hay: ${todas.map((i) => i.integracion).join(", ")}.`,
      });
    }
    return ok({ integraciones }, integracionesEnTexto(integraciones));
  },
};

export const MCP_TOOLS: McpTool[] = [
  CATALOGO_TOOL,
  PASOS_TOOL,
  INTEGRACIONES_TOOL,
  DATOS_DEFINIR_TOOL,
  DATOS_GUARDAR_TOOL,
  DATOS_LISTAR_TOOL,
  DATOS_COLECCIONES_TOOL,
  DATOS_OBTENER_TOOL,
  DATOS_BORRAR_TOOL,
  WORKFLOW_LISTAR_TOOL,
  WORKFLOW_OBTENER_TOOL,
  WORKFLOW_CREAR_TOOL,
  WORKFLOW_EDITAR_TOOL,
  WORKFLOW_BORRAR_TOOL,
  WORKFLOW_EJECUTAR_TOOL,
  WORKFLOW_HISTORIAL_TOOL,
  PAGINA_ARMAR_TOOL,
  PAGINA_PUBLICAR_TOOL,
  PAGINA_LEER_TOOL,
];

/** Qué acción (o disparador) tiene un nodo, para mostrarlo en un mensaje. */
function accionDeNodo(nodo: {
  data?: { config?: { actionType?: unknown; triggerType?: unknown } };
}): string {
  const actionType = nodo.data?.config?.actionType;
  if (typeof actionType === "string") {
    return actionType;
  }
  const triggerType = nodo.data?.config?.triggerType;
  if (typeof triggerType === "string") {
    return `Disparador: ${triggerType}`;
  }
  return "";
}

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
