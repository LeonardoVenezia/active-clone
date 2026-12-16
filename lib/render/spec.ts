/**
 * json-render: validación de la especificación de página.
 *
 * El agente manda un JSON; acá se decide si es una página válida del catálogo
 * (lib/render/catalog.ts). Todo lo que no está declarado se rechaza con la
 * ruta exacta del error, para que el agente pueda corregir sin adivinar.
 * Nada de esto ejecuta código ni toca la base: es lógica pura.
 *
 * Módulo puro (sin server-only) para pruebas offline.
 */

import {
  ACTION_SPECS,
  type ActionKind,
  componentSpec,
  type PropSpec,
  SPEC_LIMITS,
  SPEC_VERSION,
} from "./catalog";

export type SpecError = { ruta: string; mensaje: string };

export type PageAction =
  | { id: string; tipo: "ejecutar_workflow" }
  | { id: string; tipo: "llamar_workflow" }
  | {
      id: string;
      tipo: "guardar_registro";
      coleccion: string;
      campoClave?: string;
    }
  | { id: string; tipo: "marcar_campo"; coleccion: string; campo: string };

export type SpecColumn = { campo: string; etiqueta?: string };
export type SpecRowAction = { accion: string; texto: string };
export type SpecField = {
  nombre: string;
  etiqueta: string;
  tipo: "texto" | "numero" | "booleano" | "fecha";
  obligatorio: boolean;
};
export type SpecNode = {
  tipo: string;
  props: Record<string, unknown>;
  hijos: SpecNode[];
};

export type PageSpec = {
  version: typeof SPEC_VERSION;
  titulo: string;
  acciones: PageAction[];
  raiz: SpecNode;
};

export type ParseResult =
  | { ok: true; spec: PageSpec }
  | { ok: false; errores: SpecError[] };

/** Nombre de colección y de campo: los mismos límites que Datos (lib/datos). */
export const COLLECTION_RE = /^[a-z0-9_]{1,40}$/;
export const FIELD_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const ACTION_ID_RE = /^[a-z][a-z0-9_]{0,39}$/;

type Ctx = {
  acciones: PageAction[];
  nodos: number;
  errores: SpecError[];
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const error = (ctx: Ctx, ruta: string, mensaje: string) => {
  ctx.errores.push({ ruta, mensaje });
};

/** Texto obligatorio u opcional con tope de longitud. Devuelve undefined si no sirve. */
function readText(
  ctx: Ctx,
  ruta: string,
  value: unknown,
  spec: { max: number; obligatorio?: boolean }
): string | undefined {
  if (value === undefined || value === null || value === "") {
    if (spec.obligatorio) {
      error(ctx, ruta, "Falta este texto obligatorio.");
    }
    return;
  }
  if (typeof value !== "string") {
    error(ctx, ruta, "Tiene que ser texto.");
    return;
  }
  const text = value.trim();
  if (!text) {
    if (spec.obligatorio) {
      error(ctx, ruta, "No puede estar vacío.");
    }
    return;
  }
  if (text.length > spec.max) {
    error(ctx, ruta, `Máximo ${spec.max} caracteres.`);
    return;
  }
  return text;
}

function readCollection(
  ctx: Ctx,
  ruta: string,
  value: unknown
): string | undefined {
  if (typeof value !== "string" || !COLLECTION_RE.test(value)) {
    error(
      ctx,
      ruta,
      "Nombre de colección inválido: sólo minúsculas, números y _ (máximo 40)."
    );
    return;
  }
  return value;
}

function readField(ctx: Ctx, ruta: string, value: unknown): string | undefined {
  if (typeof value !== "string" || !FIELD_RE.test(value)) {
    error(
      ctx,
      ruta,
      "Nombre de campo inválido: letras, números y _, empezando con letra."
    );
    return;
  }
  return value;
}

/** El valor de un stat: texto fijo o el conteo de una colección. */
function readStatValue(ctx: Ctx, ruta: string, value: unknown): unknown {
  if (typeof value === "string") {
    if (!value.trim() || value.trim().length > 80) {
      error(
        ctx,
        ruta,
        "El texto del stat tiene que tener entre 1 y 80 caracteres."
      );
      return;
    }
    return value.trim();
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length !== 1 || keys[0] !== "contar") {
      error(
        ctx,
        ruta,
        'Un stat sólo acepta un texto o {"contar": "<coleccion>"}.'
      );
      return;
    }
    const coleccion = readCollection(ctx, `${ruta}.contar`, value.contar);
    return coleccion ? { contar: coleccion } : undefined;
  }
  error(ctx, ruta, 'Un stat sólo acepta un texto o {"contar": "<coleccion>"}.');
}

function readColumns(
  ctx: Ctx,
  ruta: string,
  value: unknown
): SpecColumn[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    error(ctx, ruta, "Declará al menos una columna: [{ campo, etiqueta? }].");
    return;
  }
  if (value.length > SPEC_LIMITS.maxTableColumns) {
    error(ctx, ruta, `Máximo ${SPEC_LIMITS.maxTableColumns} columnas.`);
    return;
  }
  const out: SpecColumn[] = [];
  value.forEach((raw, i) => {
    const at = `${ruta}[${i}]`;
    if (!isRecord(raw)) {
      error(ctx, at, "Cada columna es un objeto { campo, etiqueta? }.");
      return;
    }
    const extra = Object.keys(raw).filter(
      (k) => k !== "campo" && k !== "etiqueta"
    );
    if (extra.length) {
      error(
        ctx,
        at,
        `Propiedad no permitida en una columna: ${extra.join(", ")}.`
      );
      return;
    }
    const campo = readField(ctx, `${at}.campo`, raw.campo);
    if (!campo) {
      return;
    }
    if (out.some((c) => c.campo === campo)) {
      error(ctx, at, `La columna "${campo}" está repetida.`);
      return;
    }
    const etiqueta = readText(ctx, `${at}.etiqueta`, raw.etiqueta, { max: 40 });
    out.push(etiqueta ? { campo, etiqueta } : { campo });
  });
  return out;
}

const FIELD_TYPES = ["texto", "numero", "booleano", "fecha"] as const;

/** Campos que la página declara para mandarle al workflow. */
function readFields(
  ctx: Ctx,
  ruta: string,
  value: unknown
): SpecField[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    error(
      ctx,
      ruta,
      "Declará al menos un campo: [{ nombre, tipo, etiqueta?, obligatorio? }]."
    );
    return;
  }
  if (value.length > SPEC_LIMITS.maxTableColumns) {
    error(ctx, ruta, `Máximo ${SPEC_LIMITS.maxTableColumns} campos.`);
    return;
  }
  const out: SpecField[] = [];
  value.forEach((raw, i) => {
    const at = `${ruta}[${i}]`;
    if (!isRecord(raw)) {
      error(ctx, at, "Cada campo es un objeto { nombre, tipo, ... }.");
      return;
    }
    const extra = Object.keys(raw).filter(
      (k) => !["nombre", "tipo", "etiqueta", "obligatorio"].includes(k)
    );
    if (extra.length) {
      error(
        ctx,
        at,
        `Propiedad no permitida en un campo: ${extra.join(", ")}.`
      );
      return;
    }
    const nombre = readField(ctx, `${at}.nombre`, raw.nombre);
    if (!nombre) {
      return;
    }
    if (out.some((f) => f.nombre === nombre)) {
      error(ctx, at, `El campo "${nombre}" está repetido.`);
      return;
    }
    if (
      typeof raw.tipo !== "string" ||
      !(FIELD_TYPES as readonly string[]).includes(raw.tipo)
    ) {
      error(ctx, `${at}.tipo`, `Tipos permitidos: ${FIELD_TYPES.join(", ")}.`);
      return;
    }
    if (raw.obligatorio !== undefined && typeof raw.obligatorio !== "boolean") {
      error(ctx, `${at}.obligatorio`, "Tiene que ser verdadero o falso.");
      return;
    }
    const etiqueta =
      readText(ctx, `${at}.etiqueta`, raw.etiqueta, { max: 40 }) ?? nombre;
    out.push({
      nombre,
      etiqueta,
      tipo: raw.tipo as SpecField["tipo"],
      obligatorio: raw.obligatorio === true,
    });
  });
  return out;
}

function readRowActions(
  ctx: Ctx,
  ruta: string,
  value: unknown,
  coleccion: string | undefined
): SpecRowAction[] | undefined {
  if (value === undefined) {
    return;
  }
  if (!Array.isArray(value)) {
    error(ctx, ruta, "Las acciones de fila son [{ accion, texto }].");
    return;
  }
  if (value.length > SPEC_LIMITS.maxRowActions) {
    error(ctx, ruta, `Máximo ${SPEC_LIMITS.maxRowActions} acciones por fila.`);
    return;
  }
  const out: SpecRowAction[] = [];
  value.forEach((raw, i) => {
    const at = `${ruta}[${i}]`;
    if (!isRecord(raw)) {
      error(ctx, at, "Cada acción de fila es un objeto { accion, texto }.");
      return;
    }
    const texto = readText(ctx, `${at}.texto`, raw.texto, {
      max: 40,
      obligatorio: true,
    });
    if (typeof raw.accion !== "string") {
      error(ctx, `${at}.accion`, "Falta el id de una acción declarada.");
      return;
    }
    const declared = ctx.acciones.find((a) => a.id === raw.accion);
    if (!declared) {
      error(ctx, `${at}.accion`, `No existe la acción "${raw.accion}".`);
      return;
    }
    if (declared.tipo !== "marcar_campo") {
      error(
        ctx,
        `${at}.accion`,
        "Las acciones de fila sólo pueden ser marcar_campo."
      );
      return;
    }
    if (!coleccion || declared.coleccion !== coleccion) {
      error(
        ctx,
        `${at}.accion`,
        `La acción "${declared.id}" escribe en otra colección que la tabla.`
      );
      return;
    }
    if (out.some((a) => a.accion === declared.id)) {
      error(ctx, at, `La acción "${declared.id}" está repetida.`);
      return;
    }
    if (texto) {
      out.push({ accion: declared.id, texto });
    }
  });
  return out;
}

/**
 * Una propiedad declarada en el catálogo. Devuelve el valor normalizado.
 * Es un despacho por tipo de propiedad: cada rama es una regla del contrato,
 * y separarlas en funciones sueltas no las haría más claras.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: despacho por tipo de propiedad del catálogo
function readProp(
  ctx: Ctx,
  prop: {
    ruta: string;
    spec: PropSpec;
    value: unknown;
    node: Record<string, unknown>;
  }
): unknown {
  const { ruta, spec, value, node } = prop;
  switch (spec.tipo) {
    case "texto":
      return readText(ctx, ruta, value, spec);
    case "campo":
      if (value === undefined) {
        if (spec.obligatorio) {
          error(ctx, ruta, "Falta este nombre de campo.");
        }
        return;
      }
      return readField(ctx, ruta, value);
    case "coleccion":
      if (value === undefined) {
        if (spec.obligatorio) {
          error(ctx, ruta, "Falta la colección.");
        }
        return;
      }
      return readCollection(ctx, ruta, value);
    case "columnas":
      if (value === undefined) {
        if (spec.obligatorio) {
          error(ctx, ruta, "Falta la lista de columnas.");
        }
        return;
      }
      return readColumns(ctx, ruta, value);
    case "campos": {
      if (value === undefined) {
        if (spec.obligatorio) {
          error(ctx, ruta, "Falta la lista de campos.");
        }
        return;
      }
      return readFields(ctx, ruta, value);
    }
    case "accionesDeFila": {
      const coleccion =
        typeof node.coleccion === "string" ? node.coleccion : undefined;
      return readRowActions(ctx, ruta, value, coleccion);
    }
    case "valorStat":
      if (value === undefined) {
        if (spec.obligatorio) {
          error(ctx, ruta, "Falta el valor del stat.");
        }
        return;
      }
      return readStatValue(ctx, ruta, value);
    case "opcion": {
      if (value === undefined) {
        return spec.porDefecto;
      }
      if (typeof value !== "string" || !spec.valores.includes(value)) {
        error(ctx, ruta, `Valores permitidos: ${spec.valores.join(", ")}.`);
        return;
      }
      return value;
    }
    case "booleano": {
      if (value === undefined) {
        return spec.porDefecto;
      }
      if (typeof value !== "boolean") {
        error(ctx, ruta, "Tiene que ser verdadero o falso.");
        return;
      }
      return value;
    }
    case "accion": {
      if (value === undefined) {
        if (spec.obligatorio) {
          error(ctx, ruta, "Falta el id de una acción declarada.");
        }
        return;
      }
      if (typeof value !== "string") {
        error(ctx, ruta, "Tiene que ser el id de una acción declarada.");
        return;
      }
      const declared = ctx.acciones.find((a) => a.id === value);
      if (!declared) {
        error(ctx, ruta, `No existe la acción "${value}".`);
        return;
      }
      return declared.id;
    }
    default:
      return;
  }
}

/** Un nodo del árbol: tipo conocido, props declaradas, hijos donde corresponda. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: recorre el árbol aplicando el contrato del catálogo
function readNode(
  ctx: Ctx,
  ruta: string,
  raw: unknown,
  depth: number
): SpecNode | undefined {
  if (depth > SPEC_LIMITS.maxDepth) {
    error(ctx, ruta, `Máximo ${SPEC_LIMITS.maxDepth} niveles de anidado.`);
    return;
  }
  ctx.nodos += 1;
  if (ctx.nodos > SPEC_LIMITS.maxNodes) {
    error(ctx, ruta, `Máximo ${SPEC_LIMITS.maxNodes} componentes por página.`);
    return;
  }
  if (!isRecord(raw)) {
    error(ctx, ruta, "Cada componente es un objeto { tipo, props, hijos }.");
    return;
  }
  const allowed = new Set(["tipo", "props", "hijos"]);
  const extra = Object.keys(raw).filter((k) => !allowed.has(k));
  if (extra.length) {
    error(
      ctx,
      ruta,
      `Propiedad no permitida en el componente: ${extra.join(", ")}.`
    );
    return;
  }
  if (typeof raw.tipo !== "string") {
    error(ctx, `${ruta}.tipo`, "Falta el tipo de componente.");
    return;
  }
  const component = componentSpec(raw.tipo);
  if (!component) {
    error(
      ctx,
      `${ruta}.tipo`,
      `Componente desconocido "${raw.tipo}". Usá catalogo_componentes para ver los válidos.`
    );
    return;
  }
  const rawProps = raw.props === undefined ? {} : raw.props;
  if (!isRecord(rawProps)) {
    error(ctx, `${ruta}.props`, "props tiene que ser un objeto.");
    return;
  }
  const unknownProps = Object.keys(rawProps).filter(
    (k) => !(k in component.props)
  );
  if (unknownProps.length) {
    error(
      ctx,
      `${ruta}.props`,
      `Propiedad no declarada en ${component.tipo}: ${unknownProps.join(", ")}.`
    );
  }
  const props: Record<string, unknown> = {};
  for (const [name, propSpec] of Object.entries(component.props)) {
    const value = readProp(ctx, {
      ruta: `${ruta}.props.${name}`,
      spec: propSpec,
      value: rawProps[name],
      node: rawProps,
    });
    if (value !== undefined) {
      props[name] = value;
    }
  }
  const action = ctx.acciones.find((a) => a.id === props.accion);
  if (
    component.tipo === "form" &&
    action &&
    action.tipo !== "guardar_registro" &&
    action.tipo !== "llamar_workflow"
  ) {
    error(
      ctx,
      `${ruta}.props.accion`,
      "El formulario sólo puede guardar un registro o llamar al workflow."
    );
  }
  if (
    component.tipo === "form" &&
    action?.tipo === "llamar_workflow" &&
    (!Array.isArray(props.campos) || props.campos.length === 0)
  ) {
    error(
      ctx,
      `${ruta}.props.campos`,
      "Un formulario que llama al workflow tiene que declarar sus campos."
    );
  }
  if (
    component.tipo === "form" &&
    action?.tipo === "guardar_registro" &&
    props.campos
  ) {
    error(
      ctx,
      `${ruta}.props.campos`,
      "Con guardar_registro los campos salen de la colección: no se declaran acá."
    );
  }
  if (
    component.tipo === "button" &&
    action &&
    action.tipo !== "ejecutar_workflow"
  ) {
    error(
      ctx,
      `${ruta}.props.accion`,
      "Un botón suelto sólo puede ejecutar el workflow: las demás acciones van en la tabla o en el formulario."
    );
  }
  const rawChildren = raw.hijos;
  if (component.hijos === "ninguno") {
    if (
      rawChildren !== undefined &&
      (!Array.isArray(rawChildren) || rawChildren.length > 0)
    ) {
      error(
        ctx,
        `${ruta}.hijos`,
        `${component.tipo} no lleva componentes adentro.`
      );
    }
    return { tipo: component.tipo, props, hijos: [] };
  }
  if (rawChildren !== undefined && !Array.isArray(rawChildren)) {
    error(ctx, `${ruta}.hijos`, "hijos tiene que ser una lista.");
    return;
  }
  const hijos: SpecNode[] = [];
  for (const [i, child] of (rawChildren ?? []).entries()) {
    const node = readNode(ctx, `${ruta}.hijos[${i}]`, child, depth + 1);
    if (node) {
      hijos.push(node);
    }
  }
  return { tipo: component.tipo, props, hijos };
}

/** Una acción declarada en `acciones`. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: un tipo de acción por rama, con sus parámetros
function readAction(
  ctx: Ctx,
  ruta: string,
  raw: unknown
): PageAction | undefined {
  if (!isRecord(raw)) {
    error(ctx, ruta, "Cada acción es un objeto { id, tipo, ... }.");
    return;
  }
  const { id, tipo } = raw;
  if (typeof id !== "string" || !ACTION_ID_RE.test(id)) {
    error(
      ctx,
      `${ruta}.id`,
      "Id de acción inválido: minúsculas, números y _, empezando con letra."
    );
    return;
  }
  if (typeof tipo !== "string" || !(tipo in ACTION_SPECS)) {
    error(
      ctx,
      `${ruta}.tipo`,
      `Tipo de acción desconocido. Válidos: ${Object.keys(ACTION_SPECS).join(", ")}.`
    );
    return;
  }
  const kind = tipo as ActionKind;
  const allowed = new Set([
    "id",
    "tipo",
    ...Object.keys(ACTION_SPECS[kind].props),
  ]);
  const extra = Object.keys(raw).filter((k) => !allowed.has(k));
  if (extra.length) {
    error(
      ctx,
      `${ruta}`,
      `Propiedad no permitida en la acción: ${extra.join(", ")}.`
    );
    return;
  }
  if (kind === "ejecutar_workflow" || kind === "llamar_workflow") {
    return { id, tipo: kind };
  }
  if (kind === "guardar_registro") {
    const coleccion = readCollection(ctx, `${ruta}.coleccion`, raw.coleccion);
    const campoClave =
      raw.campoClave === undefined
        ? undefined
        : readField(ctx, `${ruta}.campoClave`, raw.campoClave);
    if (!coleccion) {
      return;
    }
    return campoClave
      ? { id, tipo: kind, coleccion, campoClave }
      : { id, tipo: kind, coleccion };
  }
  const coleccion = readCollection(ctx, `${ruta}.coleccion`, raw.coleccion);
  const campo = readField(ctx, `${ruta}.campo`, raw.campo);
  if (!(coleccion && campo)) {
    return;
  }
  return { id, tipo: kind, coleccion, campo };
}

/** Reglas de conjunto de las acciones: ids únicos, una de cada tipo, un solo campo marcado. */
function checkActions(ctx: Ctx, acciones: PageAction[]) {
  const ids = new Set<string>();
  for (const [i, a] of acciones.entries()) {
    if (ids.has(a.id)) {
      error(ctx, `acciones[${i}].id`, `El id "${a.id}" está repetido.`);
    }
    ids.add(a.id);
  }
  if (acciones.filter((a) => a.tipo === "ejecutar_workflow").length > 1) {
    error(ctx, "acciones", "Sólo puede haber una acción ejecutar_workflow.");
  }
  const runs = acciones.filter(
    (a) => a.tipo === "ejecutar_workflow" || a.tipo === "llamar_workflow"
  );
  if (runs.length > 1) {
    error(
      ctx,
      "acciones",
      "Sólo puede haber una acción que corra el workflow."
    );
  }
  if (acciones.filter((a) => a.tipo === "guardar_registro").length > 1) {
    error(ctx, "acciones", "Sólo puede haber una acción guardar_registro.");
  }
  const marked = acciones.filter(
    (a): a is Extract<PageAction, { tipo: "marcar_campo" }> =>
      a.tipo === "marcar_campo"
  );
  const fields = new Set(marked.map((a) => a.campo));
  if (fields.size > 1) {
    error(
      ctx,
      "acciones",
      "Todas las acciones marcar_campo escriben el mismo campo (por ejemplo estado)."
    );
  }
  const collections = new Set(marked.map((a) => a.coleccion));
  if (collections.size > 1) {
    error(
      ctx,
      "acciones",
      "Todas las acciones marcar_campo escriben en la misma colección."
    );
  }
}

/**
 * Valida una especificación de página. `ok:false` trae todos los errores con su
 * ruta, nunca el primero: el agente corrige en una sola vuelta.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: valida las cuatro partes de la página y junta todos los errores
export function parsePageSpec(input: unknown): ParseResult {
  const ctx: Ctx = { acciones: [], nodos: 0, errores: [] };
  if (!isRecord(input)) {
    return {
      ok: false,
      errores: [
        { ruta: "", mensaje: "La página tiene que ser un objeto JSON." },
      ],
    };
  }
  const allowed = new Set(["version", "titulo", "acciones", "raiz"]);
  const extra = Object.keys(input).filter((k) => !allowed.has(k));
  if (extra.length) {
    error(ctx, "", `Propiedad no permitida en la página: ${extra.join(", ")}.`);
  }
  if (input.version !== SPEC_VERSION) {
    error(ctx, "version", `version tiene que ser ${SPEC_VERSION}.`);
  }
  const titulo = readText(ctx, "titulo", input.titulo, {
    max: 80,
    obligatorio: true,
  });
  const rawActions = input.acciones === undefined ? [] : input.acciones;
  if (!Array.isArray(rawActions)) {
    error(ctx, "acciones", "acciones tiene que ser una lista.");
  } else if (rawActions.length > SPEC_LIMITS.maxActions) {
    error(ctx, "acciones", `Máximo ${SPEC_LIMITS.maxActions} acciones.`);
  } else {
    for (const [i, raw] of rawActions.entries()) {
      const action = readAction(ctx, `acciones[${i}]`, raw);
      if (action) {
        ctx.acciones.push(action);
      }
    }
    checkActions(ctx, ctx.acciones);
  }
  const raiz = readNode(ctx, "raiz", input.raiz, 1);
  if (raiz && raiz.tipo !== "page") {
    error(
      ctx,
      "raiz.tipo",
      "La raíz de la página tiene que ser el componente page."
    );
  }
  if (ctx.errores.length > 0 || !(raiz && titulo)) {
    return { ok: false, errores: ctx.errores };
  }
  const spec: PageSpec = {
    version: SPEC_VERSION,
    titulo,
    acciones: ctx.acciones,
    raiz,
  };
  const size = new TextEncoder().encode(JSON.stringify(spec)).length;
  if (size > SPEC_LIMITS.maxSpecBytes) {
    return {
      ok: false,
      errores: [
        {
          ruta: "",
          mensaje: `La página supera ${SPEC_LIMITS.maxSpecBytes} bytes.`,
        },
      ],
    };
  }
  return { ok: true, spec };
}

/** Colecciones que la página lee o escribe (para traer los datos justos). */
export function specCollections(spec: PageSpec): string[] {
  const out = new Set<string>();
  const visit = (node: SpecNode) => {
    const coleccion = node.props.coleccion;
    if (typeof coleccion === "string") {
      out.add(coleccion);
    }
    const valor = node.props.valor;
    if (isRecord(valor) && typeof valor.contar === "string") {
      out.add(valor.contar);
    }
    for (const child of node.hijos) {
      visit(child);
    }
  };
  visit(spec.raiz);
  for (const a of spec.acciones) {
    if (a.tipo === "guardar_registro" || a.tipo === "marcar_campo") {
      out.add(a.coleccion);
    }
  }
  return [...out];
}

/** La acción guardar_registro de la página, si declara un formulario. */
export function formAction(
  spec: PageSpec
): Extract<PageAction, { tipo: "guardar_registro" }> | undefined {
  return spec.acciones.find(
    (a): a is Extract<PageAction, { tipo: "guardar_registro" }> =>
      a.tipo === "guardar_registro"
  );
}

/** El nodo form de la página, si hay uno. */
export function formNode(spec: PageSpec): SpecNode | undefined {
  let found: SpecNode | undefined;
  const visit = (node: SpecNode) => {
    if (found) {
      return;
    }
    if (node.tipo === "form") {
      found = node;
      return;
    }
    for (const child of node.hijos) {
      visit(child);
    }
  };
  visit(spec.raiz);
  return found;
}

/** Colección principal de la página: la del formulario, o la de la primera tabla/lista. */
export function primaryCollection(spec: PageSpec): string | undefined {
  const form = formNode(spec);
  if (form && typeof form.props.accion === "string") {
    const action = spec.acciones.find((a) => a.id === form.props.accion);
    if (action && action.tipo === "guardar_registro") {
      return action.coleccion;
    }
  }
  let found: string | undefined;
  const visit = (node: SpecNode) => {
    if (found) {
      return;
    }
    if (typeof node.props.coleccion === "string") {
      found = node.props.coleccion;
      return;
    }
    for (const child of node.hijos) {
      visit(child);
    }
  };
  visit(spec.raiz);
  return found;
}
