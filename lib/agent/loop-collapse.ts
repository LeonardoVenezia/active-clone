import type { FlowEdge, FlowNode } from "@/lib/flow-validator";

// Copia local de la lectura de la fuente: este módulo se prueba con node --test,
// que no resuelve el alias "@/".
const REF_RE = /^\{\{@([\w-]+):([\s\S]*)\}\}$/;
const ITEM_SUFFIX_RE = /^\.item(\.|$)/;

const loopSource = (n: FlowNode): string =>
  String(
    (n.data?.config as { source?: unknown } | undefined)?.source ?? ""
  ).trim();

/**
 * Colapso determinista de Loops hermanos.
 *
 * El modelo no obedece la instrucción de la ronda correctiva: mide 0 de 3 en
 * el pedido de reclamos, con la regla ya disparando. Así que después de la
 * última ronda, si el patrón sigue, lo arreglamos nosotros: los pasos de los
 * Loops hermanos se mueven adentro del Loop que queda, las referencias se
 * reescriben y los Loops sobrantes se borran.
 *
 * Regla de oro: ante la duda, no colapsar. Una estructura mala con aviso es
 * mejor que un flujo que parece lindo y lee datos que no existen.
 */

type LoopNode = FlowNode & { data?: { label?: string; config?: LoopConfig } };
type LoopConfig = {
  actionType?: unknown;
  source?: unknown;
  steps?: unknown[];
  [key: string]: unknown;
};

export type CollapseResult =
  | { kind: "none" }
  | { kind: "refused"; reason: string }
  | {
      kind: "collapsed";
      nodes: FlowNode[];
      edges: FlowEdge[];
      survivor: string;
      survivorLabel: string;
      removed: string[];
      movedSteps: number;
    };

const isLoop = (n: FlowNode) =>
  String((n.data?.config as LoopConfig | undefined)?.actionType ?? "") ===
  "Loop";

const labelOf = (n: FlowNode) => String(n.data?.label ?? n.id);

const stepsOf = (n: FlowNode): unknown[] => {
  const steps = (n.data?.config as LoopConfig | undefined)?.steps;
  return Array.isArray(steps) ? steps : [];
};

/** `{{@nodo:Etiqueta...}}` -> { id, rest } */
function parseRef(text: string): { id: string; rest: string } | null {
  const m = REF_RE.exec(text.trim());
  if (!m) {
    return null;
  }
  const id = m[1];
  const afterLabel = m[2].slice(
    m[2].indexOf(".") === -1 ? m[2].length : m[2].indexOf(".")
  );
  return { id, rest: afterLabel };
}

/**
 * Un Loop hermano lee la lista del Loop que lo precede (`@loop:Etiqueta.items`):
 * ahí el Loop que sobrevive es el de arriba, no uno del grupo.
 */
function upstreamLoop(
  source: string,
  loopsById: Map<string, LoopNode>
): LoopNode | null {
  const ref = parseRef(source);
  if (!ref) {
    return null;
  }
  return loopsById.get(ref.id) ?? null;
}

/** Referencias a un Loop que se borra, desde cualquier nodo que no se mueve. */
function refsOutside(
  nodes: FlowNode[],
  deleted: Set<string>,
  movingTexts: string[]
): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (deleted.has(n.id)) {
      continue;
    }
    const txt = JSON.stringify(
      (n.data as { config?: unknown } | undefined)?.config ?? {}
    );
    if (!txt.includes("{{@")) {
      continue;
    }
    for (const id of deleted) {
      if (!txt.includes(`{{@${id}:`)) {
        continue;
      }
      // El propio Loop que sobrevive puede nombrarlos sólo si su config no los usa como dato.
      if (movingTexts.includes(txt)) {
        continue;
      }
      out.push(`${labelOf(n)} (${n.id}) lee la salida de ${id}`);
    }
  }
  return out;
}

/** Reescribe `@borrado:Etiqueta.item...` -> `@sobreviviente:Etiqueta.item...`. */
function rewriteSteps(
  steps: unknown[],
  map: Map<string, { id: string; label: string }>
): { steps: unknown[]; bad: string[] } {
  const bad: string[] = [];
  const walk = (value: unknown): unknown => {
    if (typeof value === "string") {
      return value.replace(
        /\{\{@([\w-]+):([^}]*)\}\}/g,
        (whole, id: string, rest: string) => {
          const target = map.get(id);
          if (!target) {
            return whole;
          }
          const dot = rest.indexOf(".");
          const suffix = dot === -1 ? "" : rest.slice(dot);
          if (!ITEM_SUFFIX_RE.test(suffix)) {
            // `.result`, `.items`, `.index`: no hay forma segura de reescribirlo.
            bad.push(`${id}${suffix || " (sin sufijo)"}`);
            return whole;
          }
          return `{{@${target.id}:${target.label}${suffix}}}`;
        }
      );
    }
    if (Array.isArray(value)) {
      return value.map(walk);
    }
    if (value && typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out[k] = walk(v);
      }
      return out;
    }
    return value;
  };
  return { steps: steps.map(walk), bad };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function findSiblingGroup(loops: LoopNode[]): LoopNode[] | null {
  const bySource = new Map<string, LoopNode[]>();
  for (const loop of loops) {
    const source = loopSource(loop);
    if (!source) {
      continue;
    }
    const key = source.toLowerCase();
    bySource.set(key, [...(bySource.get(key) ?? []), loop]);
  }
  return [...bySource.values()].find((g) => g.length > 1) ?? null;
}

/** Un Loop con más de una entrada o salida no se puede re-cablear sin adivinar. */
function unrewirableEdge(
  edges: FlowEdge[],
  deleted: Set<string>,
  loopsById: Map<string, LoopNode>
): string | null {
  for (const e of edges) {
    const fromDeleted = deleted.has(e.source);
    const toDeleted = deleted.has(e.target);
    if (!(fromDeleted || toDeleted)) {
      continue;
    }
    if (fromDeleted && toDeleted) {
      continue;
    }
    const id = fromDeleted ? e.source : e.target;
    const loop = loopsById.get(id);
    const incoming = edges.filter((x) => x.target === id);
    const outgoing = edges.filter((x) => x.source === id);
    if (incoming.length > 1 || outgoing.length > 1) {
      return `«${loop ? labelOf(loop) : id}» tiene más de una entrada o salida y no sé cómo re-cablearlo`;
    }
  }
  return null;
}

function buildRewired(
  edges: FlowEdge[],
  deletedLoops: LoopNode[],
  deleted: Set<string>,
  survivor: LoopNode
): FlowEdge[] {
  const rewired: FlowEdge[] = [];
  for (const loop of deletedLoops) {
    const inEdge = edges.find(
      (e) => e.target === loop.id && !deleted.has(e.source)
    );
    const outEdge = edges.find(
      (e) => e.source === loop.id && !deleted.has(e.target)
    );
    if (inEdge && outEdge) {
      rewired.push({ source: inEdge.source, target: outEdge.target });
    } else if (inEdge) {
      // Sin salida: el Loop era una rama final; la entrada queda conectada al sobreviviente.
      rewired.push({ source: inEdge.source, target: survivor.id });
    } else if (outEdge) {
      rewired.push({ source: survivor.id, target: outEdge.target });
    }
  }
  return rewired;
}

function mergeEdges(kept: FlowEdge[], rewired: FlowEdge[]): FlowEdge[] {
  const nextEdges = clone(kept);
  const seen = new Set(nextEdges.map((e) => `${e.source}->${e.target}`));
  for (const e of rewired) {
    const key = `${e.source}->${e.target}`;
    if (seen.has(key) || e.source === e.target) {
      continue;
    }
    seen.add(key);
    nextEdges.push({ source: e.source, target: e.target });
  }
  return nextEdges;
}

export function collapseSiblingLoops(
  nodes: FlowNode[],
  edges: FlowEdge[]
): CollapseResult {
  const loops = nodes.filter(isLoop) as LoopNode[];
  if (loops.length < 2) {
    return { kind: "none" };
  }
  const loopsById = new Map(loops.map((l) => [l.id, l]));

  // Grupos de Loops que comparten lista de origen (misma comparación que la regla).
  const group = findSiblingGroup(loops);
  if (!group) {
    return { kind: "none" };
  }

  const source = loopSource(group[0]);
  const upstream = upstreamLoop(source, loopsById);
  const survivor = upstream ?? group[0];
  const deletedLoops = group.filter((l) => l.id !== survivor.id);
  const deleted = new Set(deletedLoops.map((l) => l.id));
  if (!deleted.size) {
    return { kind: "none" };
  }

  // Los pasos que se mueven, ya reescritos hacia el Loop que sobrevive.
  const map = new Map(
    [...deleted].map((id) => [
      id,
      { id: survivor.id, label: labelOf(survivor) },
    ])
  );
  const moved: unknown[] = [];
  const badRefs: string[] = [];
  for (const loop of deletedLoops) {
    const r = rewriteSteps(stepsOf(loop), map);
    moved.push(...r.steps);
    badRefs.push(...r.bad);
  }
  if (badRefs.length) {
    return {
      kind: "refused",
      reason: `no puedo reescribir con seguridad referencias a ${badRefs[0]}`,
    };
  }

  const outside = refsOutside(nodes, deleted, []);
  if (outside.length) {
    return {
      kind: "refused",
      reason: `otro paso lee la salida de un Loop que habría que borrar: ${outside[0]}`,
    };
  }

  const unrewirable = unrewirableEdge(edges, deleted, loopsById);
  if (unrewirable) {
    return { kind: "refused", reason: unrewirable };
  }
  const kept = edges.filter(
    (e) => !(deleted.has(e.source) || deleted.has(e.target))
  );
  const nextEdges = mergeEdges(
    kept,
    buildRewired(edges, deletedLoops, deleted, survivor)
  );

  const nextNodes = clone(nodes);
  const survivorNode = nextNodes.find((n) => n.id === survivor.id) as
    | LoopNode
    | undefined;
  if (!survivorNode) {
    return {
      kind: "refused",
      reason: "no encontré el Loop que tiene que sobrevivir",
    };
  }
  const config = (survivorNode.data?.config ?? {}) as LoopConfig;
  survivorNode.data = {
    ...(survivorNode.data ?? {}),
    config: { ...config, steps: [...stepsOf(survivor), ...moved] },
  };

  const finalNodes = nextNodes.filter((n) => !deleted.has(n.id));
  return {
    kind: "collapsed",
    nodes: finalNodes,
    edges: nextEdges,
    survivor: survivor.id,
    survivorLabel: labelOf(survivor),
    removed: deletedLoops.map((l) => labelOf(l)),
    movedSteps: moved.length,
  };
}
