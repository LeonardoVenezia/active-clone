/**
 * El esqueleto tiene que aterrizar: la forma aprobada se compara con el lienzo.
 *
 * La regla que más importa acá: una rama con "si no" es UNA sola Condition con
 * sus dos aristas (true y false), no dos Conditions. Dos Conditions para la
 * misma decisión es el lienzo del cliente con ruido de más.
 *
 * Sin base de datos y sin red: es una función del esqueleto y del grafo.
 */
import type { Skeleton, SkeletonBlock } from "@/lib/agent/skeleton";
import type { FlowEdge, FlowNode } from "@/lib/flow-validator";

type Branch = Extract<SkeletonBlock, { kind: "branch" }>;

function branches(blocks: SkeletonBlock[], out: Branch[] = []): Branch[] {
  for (const block of blocks) {
    if (block.kind === "loop") {
      branches(block.blocks ?? [], out);
    } else if (block.kind === "branch") {
      out.push(block);
      branches(block.then ?? [], out);
      branches(block.else ?? [], out);
    }
  }
  return out;
}

const handles = (edges: FlowEdge[], nodeId: string): Set<string> => {
  const set = new Set<string>();
  for (const e of edges) {
    if (e.source !== nodeId) {
      continue;
    }
    const h = String(e.sourceHandle ?? "").trim();
    if (h) {
      set.add(h);
    }
  }
  return set;
};

const isCondition = (n: FlowNode) =>
  String(n.type ?? n.data?.type ?? "").toLowerCase() === "condition";

/**
 * Qué le falta al lienzo para ser la forma aprobada. Vacío = aterrizó.
 *
 * Sólo exige cuando el esqueleto declara una rama con "si no": un flujo sin
 * esqueleto, o una rama sin "si no", no cambia de comportamiento.
 */
export function branchLandingErrors(
  skeleton: Skeleton | undefined,
  nodes: FlowNode[],
  edges: FlowEdge[]
): string[] {
  if (!skeleton) {
    return [];
  }
  const withElse = branches(skeleton.blocks ?? []).filter(
    (b) => (b.else ?? []).length > 0
  );
  if (!withElse.length) {
    return [];
  }
  const conditions = nodes.filter(isCondition);
  const both = conditions.filter((n) => {
    const h = handles(edges, n.id);
    return h.has("true") && h.has("false");
  });
  // Conditions con una sola salida declarada: el camino que falta quedó sin
  // conectar, o la rama se armó como dos Conditions.
  const oneSided = conditions.filter((n) => {
    const h = handles(edges, n.id);
    return h.has("true") !== h.has("false");
  });
  const missing = withElse.length - both.length;
  if (missing <= 0) {
    return [];
  }
  const errs: string[] = [];
  if (oneSided.length) {
    for (const n of oneSided.slice(0, missing)) {
      errs.push(
        `grafo: la Condition "${n.data?.label ?? n.id}" tiene una sola salida; la rama con "si no" necesita las dos (true y false), no dos Conditions`
      );
    }
  }
  if (!errs.length) {
    errs.push(
      `grafo: la rama "${withElse[0].id}" tiene "si no" y no hay una Condition con sus dos aristas (true y false)`
    );
  }
  return errs;
}

/** Cuántas ramas con "si no" declara el esqueleto: lo que el lienzo tiene que mostrar. */
export function branchesWithElse(skeleton: Skeleton | undefined): number {
  return branches(skeleton?.blocks ?? []).filter(
    (b) => (b.else ?? []).length > 0
  ).length;
}
