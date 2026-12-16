/**
 * json-render: la página publicada vive en el nodo Frontend del workflow.
 *
 * Se guarda como texto JSON en la config del nodo (`renderSpec`), igual que el
 * resto de la config, así que viaja con el workflow, se versiona con él y no
 * necesita migración de base. Además de la especificación, se derivan los
 * campos que YA usa el panel genérico (título, colección, formulario,
 * acciones), para que las rutas de autorización existentes
 * (/api/frontend/[id]/run|submit|action) sigan valiendo sin cambios.
 *
 * Módulo puro (sin server-only) para pruebas offline.
 */

import { MAX_ACTIONS } from "../datos/frontend";
import { SPEC_LIMITS } from "./catalog";
import {
  formAction,
  formNode,
  type PageSpec,
  parsePageSpec,
  primaryCollection,
} from "./spec";

/** Clave de la config del nodo Frontend donde vive la especificación. */
export const RENDER_SPEC_KEY = "renderSpec";

type NodeLike = { data?: { config?: Record<string, unknown> } };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** El nodo Frontend del workflow, o null. */
export function frontendNode(
  nodes: unknown
): { index: number; config: Record<string, unknown> } | null {
  if (!Array.isArray(nodes)) {
    return null;
  }
  const index = (nodes as NodeLike[]).findIndex(
    (n) => isRecord(n?.data?.config) && n.data.config.actionType === "Frontend"
  );
  if (index < 0) {
    return null;
  }
  return { index, config: (nodes as NodeLike[])[index].data?.config ?? {} };
}

/** La especificación publicada en el workflow, o null si no hay o no es válida. */
export function pageSpecFromNodes(nodes: unknown): PageSpec | null {
  const node = frontendNode(nodes);
  const raw = node?.config[RENDER_SPEC_KEY];
  if (typeof raw !== "string" || raw.length > SPEC_LIMITS.maxSpecBytes) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = parsePageSpec(parsed);
  return result.ok ? result.spec : null;
}

export type DerivedConfig = {
  config: Record<string, string>;
  advertencias: string[];
};

/**
 * Config del nodo Frontend que se deriva de la especificación. Es la única
 * traducción entre la página nueva y el panel/autorización que ya existen.
 */
export function deriveFrontendConfig(spec: PageSpec): DerivedConfig {
  const advertencias: string[] = [];
  const form = formNode(spec);
  const formActionDeclared = formAction(spec);
  const collection = primaryCollection(spec) ?? "";
  const rowActions: { id: string; texto: string }[] = [];
  const marked = spec.acciones.filter(
    (a): a is Extract<PageSpec["acciones"][number], { tipo: "marcar_campo" }> =>
      a.tipo === "marcar_campo"
  );
  const visit = (node: PageSpec["raiz"]) => {
    const acciones = Array.isArray(node.props.acciones)
      ? node.props.acciones
      : [];
    for (const raw of acciones) {
      const action = raw as { accion?: unknown; texto?: unknown };
      if (
        typeof action.accion !== "string" ||
        typeof action.texto !== "string"
      ) {
        continue;
      }
      if (!rowActions.some((a) => a.id === action.accion)) {
        rowActions.push({ id: action.accion, texto: action.texto });
      }
    }
    for (const child of node.hijos) {
      visit(child);
    }
  };
  visit(spec.raiz);
  if (rowActions.length > MAX_ACTIONS) {
    advertencias.push(
      `La página declara ${rowActions.length} acciones de fila; el panel guarda las primeras ${MAX_ACTIONS}.`
    );
  }
  const config: Record<string, string> = {
    title: spec.titulo,
    collection,
    showRun: spec.acciones.some((a) => a.tipo === "ejecutar_workflow")
      ? "true"
      : "false",
    showForm: form ? "true" : "false",
    keyField: form ? (formActionDeclared?.campoClave ?? "") : "",
    actions: rowActions
      .slice(0, MAX_ACTIONS)
      .map((a) => `${a.id}=${a.texto}`)
      .join(","),
    actionField: marked[0]?.campo ?? "estado",
    [RENDER_SPEC_KEY]: JSON.stringify(spec),
  };
  if (!collection) {
    advertencias.push(
      "La página no declara tabla, lista ni formulario: no se puede saber qué colección mostrar."
    );
  }
  return { config, advertencias };
}

export type ApplyResult =
  | { ok: true; nodes: unknown[]; advertencias: string[] }
  | { ok: false; error: string };

/** Devuelve los nodos con la página publicada en el nodo Frontend (sin mutar la entrada). */
export function applyPageSpecToNodes(
  nodes: unknown,
  spec: PageSpec
): ApplyResult {
  const node = frontendNode(nodes);
  if (!node) {
    return {
      ok: false,
      error:
        "El workflow no tiene un nodo Frontend: agregalo antes de publicar una página.",
    };
  }
  const derived = deriveFrontendConfig(spec);
  if (!derived.config.collection) {
    return {
      ok: false,
      error:
        "La página necesita al menos una tabla, una lista o un formulario: de ahí sale la colección que se muestra.",
    };
  }
  const next = [...(nodes as unknown[])];
  const current = (nodes as NodeLike[])[node.index];
  next[node.index] = {
    ...current,
    data: {
      ...current?.data,
      config: { ...node.config, ...derived.config },
    },
  };
  return { ok: true, nodes: next, advertencias: derived.advertencias };
}
