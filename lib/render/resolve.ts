/**
 * json-render: de especificación validada + datos a un árbol resuelto (el
 * "plan" que dibuja la plataforma). Función pura: no toca la base ni el
 * navegador, así que se puede probar y comparar offline.
 *
 * Cada nodo del plan lleva un `id` estable (su posición en la especificación):
 * el renderer lo usa como clave de React y sirve para señalar qué parte de la
 * página se está mirando.
 *
 * El plan es también lo que devuelve la herramienta MCP `pagina_leer`, para
 * que un agente vea qué va a ver la persona sin abrir la página.
 *
 * Módulo puro (sin server-only) para pruebas offline.
 */

import type { FieldDef } from "../datos/fields";
import { SPEC_LIMITS } from "./catalog";
import type { PageAction, PageSpec, SpecNode } from "./spec";

export type CollectionData = {
  coleccion: string;
  filas: { clave: string; valor: unknown; actualizado: string }[];
  campos: FieldDef[] | null;
  /** Registros totales de la colección (puede ser mayor que las filas traídas). */
  total: number;
};

export type PageData = Record<string, CollectionData>;

export type TableRow = { clave: string; celdas: string[] };
export type ListRow = { clave: string; titulo: string; detalle: string };
export type ColumnPlan = { campo: string; etiqueta: string };

export type ResolvedNode = { id: string } & (
  | { tipo: "section"; titulo?: string; hijos: ResolvedNode[] }
  | {
      tipo: "card";
      titulo?: string;
      descripcion?: string;
      hijos: ResolvedNode[];
    }
  | {
      tipo: "alert";
      tono: string;
      titulo?: string;
      texto: string;
    }
  | { tipo: "heading"; texto: string; nivel: string }
  | { tipo: "text"; texto: string; tenue: boolean }
  | { tipo: "stat"; etiqueta: string; valor: string }
  | { tipo: "badge"; texto: string; tono: string }
  | { tipo: "divider" }
  | {
      tipo: "table";
      columnas: ColumnPlan[];
      filas: TableRow[];
      vacio: string;
      acciones: { accion: string; texto: string }[];
    }
  | {
      tipo: "list";
      titulo?: string;
      detalle?: string;
      filas: ListRow[];
      vacio: string;
    }
  | {
      tipo: "form";
      accion: string;
      titulo?: string;
      campos: FieldDef[];
      etiquetas: ColumnPlan[];
      /** true = manda los valores al workflow; false = guarda un registro. */
      llamaWorkflow: boolean;
    }
  | { tipo: "button"; accion: string; texto: string; variante: string }
);

export type ResolvedPage = {
  titulo: string;
  subtitulo?: string;
  acciones: PageAction[];
  nodos: ResolvedNode[];
};

const EMPTY_CELL = "—";
const MAX_CELL = 200;
const MAX_SERIALIZED = 120;

const dateFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});
const dateTimeFmt = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
const numberFmt = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 4 });

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Una fecha ISO (sólo fecha o fecha y hora) en formato es-AR; otro texto, recortado. */
function formatText(value: string): string {
  if (ISO_DATE.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      return dateFmt.format(date);
    }
  }
  if (ISO_DATE_TIME.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return dateTimeFmt.format(date);
    }
  }
  return value.length > MAX_CELL ? `${value.slice(0, MAX_CELL)}…` : value;
}

/** Un objeto o lista: JSON recortado (nunca HTML). */
function formatSerialized(value: unknown): string {
  let serialized: string;
  try {
    serialized = JSON.stringify(value) ?? EMPTY_CELL;
  } catch {
    serialized = EMPTY_CELL;
  }
  return serialized.length > MAX_SERIALIZED
    ? `${serialized.slice(0, MAX_SERIALIZED)}…`
    : serialized;
}

/** Texto de una celda: números, fechas y booleanos en formato es-AR; objetos serializados y recortados. */
export function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return EMPTY_CELL;
  }
  if (typeof value === "boolean") {
    return value ? "sí" : "no";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? numberFmt.format(value) : String(value);
  }
  return typeof value === "string"
    ? formatText(value)
    : formatSerialized(value);
}

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const recordOf = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** Pares campo/etiqueta declarados (columnas de una tabla, etiquetas de un formulario). */
function columnList(value: unknown): ColumnPlan[] {
  const raw = Array.isArray(value) ? value : [];
  return raw.map((column) => {
    const campo = String((column as { campo?: unknown }).campo ?? "");
    const etiqueta = str((column as { etiqueta?: unknown }).etiqueta) ?? campo;
    return { campo, etiqueta };
  });
}

/** Filas de la tabla: una por registro, con las celdas en el orden de las columnas. */
function tableRows(
  coleccion: string,
  columnas: ColumnPlan[],
  data: PageData
): TableRow[] {
  return (data[coleccion]?.filas ?? [])
    .slice(0, SPEC_LIMITS.maxRows)
    .map((fila) => {
      const record = recordOf(fila.valor);
      return {
        clave: fila.clave,
        celdas: columnas.map((c) => formatCell(record?.[c.campo])),
      };
    });
}

function resolveTable(
  id: string,
  props: Record<string, unknown>,
  data: PageData
): ResolvedNode {
  const coleccion = String(props.coleccion ?? "");
  const columnas = columnList(props.columnas);
  const rawActions = Array.isArray(props.acciones) ? props.acciones : [];
  return {
    id,
    tipo: "table",
    columnas,
    filas: tableRows(coleccion, columnas, data),
    vacio: str(props.vacio) ?? "Todavía no hay registros.",
    acciones: rawActions.map((raw) => {
      const action = raw as { accion?: unknown; texto?: unknown };
      return {
        accion: String(action.accion ?? ""),
        texto: String(action.texto ?? ""),
      };
    }),
  };
}

function resolveList(
  id: string,
  props: Record<string, unknown>,
  data: PageData
): ResolvedNode {
  const coleccion = String(props.coleccion ?? "");
  const titulo = str(props.titulo);
  const detalle = str(props.detalle);
  const filas: ListRow[] = (data[coleccion]?.filas ?? [])
    .slice(0, SPEC_LIMITS.maxRows)
    .map((fila) => {
      const record = recordOf(fila.valor);
      return {
        clave: fila.clave,
        titulo: titulo ? formatCell(record?.[titulo]) : fila.clave,
        detalle: detalle ? formatCell(record?.[detalle]) : "",
      };
    });
  return {
    id,
    tipo: "list",
    ...(titulo ? { titulo } : {}),
    ...(detalle ? { detalle } : {}),
    filas,
    vacio: str(props.vacio) ?? "Todavía no hay registros.",
  };
}

/** Campos declarados en la propia página (formulario que llama al workflow). */
function inlineFields(value: unknown): FieldDef[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((raw) => {
    const field = raw as {
      nombre?: unknown;
      tipo?: unknown;
      obligatorio?: unknown;
    };
    return {
      name: String(field.nombre ?? ""),
      type: (field.tipo ?? "texto") as FieldDef["type"],
      required: field.obligatorio === true,
    };
  });
}

/** Etiquetas de los campos declarados en la página (formulario que llama al workflow). */
function inlineLabels(value: unknown): ColumnPlan[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((raw) => {
    const field = raw as { nombre?: unknown; etiqueta?: unknown };
    const campo = String(field.nombre ?? "");
    return { campo, etiqueta: str(field.etiqueta) ?? campo };
  });
}

function resolveForm(
  id: string,
  props: Record<string, unknown>,
  data: PageData,
  acciones: PageAction[]
): ResolvedNode {
  const accion = String(props.accion ?? "");
  const action = acciones.find((a) => a.id === accion);
  const llamaWorkflow = action?.tipo === "llamar_workflow";
  const coleccion =
    action && action.tipo === "guardar_registro" ? action.coleccion : "";
  const titulo = str(props.titulo);
  return {
    id,
    tipo: "form",
    accion,
    ...(titulo ? { titulo } : {}),
    campos: llamaWorkflow
      ? inlineFields(props.campos)
      : (data[coleccion]?.campos ?? []),
    etiquetas: llamaWorkflow
      ? inlineLabels(props.campos)
      : columnList(props.etiquetas),
    llamaWorkflow,
  };
}

/** Valor de un stat: texto fijo o el total de registros de una colección. */
function statValue(valor: unknown, data: PageData): string {
  if (typeof valor === "string") {
    return valor;
  }
  if (valor && typeof valor === "object" && "contar" in valor) {
    const coleccion = String((valor as { contar: unknown }).contar);
    return String(data[coleccion]?.total ?? 0);
  }
  return EMPTY_CELL;
}

function resolveCard(
  id: string,
  node: SpecNode,
  props: Record<string, unknown>,
  ctx: { data: PageData; acciones: PageAction[] }
): ResolvedNode {
  const titulo = str(props.titulo);
  const descripcion = str(props.descripcion);
  return {
    id,
    tipo: "card",
    ...(titulo ? { titulo } : {}),
    ...(descripcion ? { descripcion } : {}),
    hijos: node.hijos
      .map((child, i) =>
        resolveNode(child, ctx.data, ctx.acciones, `${id}.${i}`)
      )
      .filter((n): n is ResolvedNode => n !== null),
  };
}

function resolveAlert(
  id: string,
  props: Record<string, unknown>
): ResolvedNode {
  const titulo = str(props.titulo);
  return {
    id,
    tipo: "alert",
    tono: str(props.tono) ?? "nota",
    ...(titulo ? { titulo } : {}),
    texto: String(props.texto ?? ""),
  };
}

function resolveNode(
  node: SpecNode,
  data: PageData,
  acciones: PageAction[],
  id: string
): ResolvedNode | null {
  const props = node.props;
  switch (node.tipo) {
    case "section": {
      const titulo = str(props.titulo);
      return {
        id,
        tipo: "section",
        ...(titulo ? { titulo } : {}),
        hijos: node.hijos
          .map((child, i) => resolveNode(child, data, acciones, `${id}.${i}`))
          .filter((n): n is ResolvedNode => n !== null),
      };
    }
    case "card":
      return resolveCard(id, node, props, { data, acciones });
    case "alert":
      return resolveAlert(id, props);
    case "heading":
      return {
        id,
        tipo: "heading",
        texto: String(props.texto ?? ""),
        nivel: str(props.nivel) ?? "2",
      };
    case "text":
      return {
        id,
        tipo: "text",
        texto: String(props.texto ?? ""),
        tenue: props.tenue === true,
      };
    case "stat":
      return {
        id,
        tipo: "stat",
        etiqueta: String(props.etiqueta ?? ""),
        valor: statValue(props.valor, data),
      };
    case "badge":
      return {
        id,
        tipo: "badge",
        texto: String(props.texto ?? ""),
        tono: str(props.tono) ?? "neutro",
      };
    case "divider":
      return { id, tipo: "divider" };
    case "table":
      return resolveTable(id, props, data);
    case "list":
      return resolveList(id, props, data);
    case "form":
      return resolveForm(id, props, data, acciones);
    case "button":
      return {
        id,
        tipo: "button",
        accion: String(props.accion ?? ""),
        texto: String(props.texto ?? ""),
        variante: str(props.variante) ?? "primario",
      };
    default:
      return null;
  }
}

/** Árbol resuelto de la página, listo para dibujar. */
export function resolvePage(spec: PageSpec, data: PageData): ResolvedPage {
  const subtitulo = str(spec.raiz.props.subtitulo);
  return {
    titulo: spec.titulo,
    ...(subtitulo ? { subtitulo } : {}),
    acciones: spec.acciones,
    nodos: spec.raiz.hijos
      .map((child, i) => resolveNode(child, data, spec.acciones, `${i}`))
      .filter((n): n is ResolvedNode => n !== null),
  };
}

/** Las líneas de texto de un nodo (sin recursión). */
function describeNode(node: ResolvedNode, pad: string): string[] {
  switch (node.tipo) {
    case "alert":
      return [
        `${pad}[${node.tono}] ${node.titulo ? `${node.titulo}: ` : ""}${node.texto}`,
      ];
    case "heading":
      return [`${pad}${"#".repeat(Number(node.nivel))} ${node.texto}`];
    case "text":
      return [`${pad}${node.texto}`];
    case "stat":
      return [`${pad}${node.etiqueta}: ${node.valor}`];
    case "badge":
      return [`${pad}[${node.texto}]`];
    case "divider":
      return [`${pad}---`];
    case "table":
      return describeTable(node, pad);
    case "list":
      return describeList(node, pad);
    case "form":
      return [
        `${pad}Formulario: ${
          node.campos.length
            ? node.campos
                .map(
                  (c) =>
                    `${node.etiquetas.find((e) => e.campo === c.name)?.etiqueta ?? c.name} (${c.type})`
                )
                .join(", ")
            : "la colección todavía no tiene campos definidos"
        }`,
      ];
    case "button":
      return [`${pad}Botón: ${node.texto}`];
    default:
      return [];
  }
}

function describeTable(
  node: Extract<ResolvedNode, { tipo: "table" }>,
  pad: string
): string[] {
  const lines = [
    `${pad}Tabla (${node.filas.length} fila${node.filas.length === 1 ? "" : "s"}): ${node.columnas.map((c) => c.etiqueta).join(" | ")}`,
  ];
  for (const fila of node.filas) {
    lines.push(`${pad}  ${fila.celdas.join(" | ")}`);
  }
  if (node.filas.length === 0) {
    lines.push(`${pad}  ${node.vacio}`);
  }
  if (node.acciones.length) {
    lines.push(
      `${pad}  Acciones por fila: ${node.acciones.map((a) => a.texto).join(", ")}`
    );
  }
  return lines;
}

function describeList(
  node: Extract<ResolvedNode, { tipo: "list" }>,
  pad: string
): string[] {
  const lines = [`${pad}Lista (${node.filas.length})`];
  for (const fila of node.filas) {
    lines.push(
      `${pad}  - ${fila.titulo}${fila.detalle ? ` · ${fila.detalle}` : ""}`
    );
  }
  if (node.filas.length === 0) {
    lines.push(`${pad}  ${node.vacio}`);
  }
  return lines;
}

/**
 * Resumen en texto del plan: lo que la persona va a ver, sin colores ni HTML.
 * Es la forma barata de que un agente verifique su propia página.
 */
export function outlinePage(plan: ResolvedPage): string[] {
  const lines: string[] = [plan.titulo];
  if (plan.subtitulo) {
    lines.push(plan.subtitulo);
  }
  const walk = (node: ResolvedNode, depth: number) => {
    const pad = "  ".repeat(depth);
    if (node.tipo === "section") {
      lines.push(`${pad}## ${node.titulo ?? "(sección)"}`);
      for (const child of node.hijos) {
        walk(child, depth + 1);
      }
      return;
    }
    if (node.tipo === "card") {
      lines.push(`${pad}Tarjeta: ${node.titulo ?? "(sin título)"}`);
      for (const child of node.hijos) {
        walk(child, depth + 1);
      }
      return;
    }
    lines.push(...describeNode(node, pad));
  };
  for (const node of plan.nodos) {
    walk(node, 0);
  }
  return lines;
}
