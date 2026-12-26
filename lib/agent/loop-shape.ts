import type { FlowNode } from "@/lib/flow-validator";

/**
 * Forma de los Loops en el grafo.
 *
 * El defecto que más se repite en pedidos "por cada elemento": el modelo arma
 * varios Loops hermanos sobre la misma lista (uno por rama) en vez de un solo
 * Loop que envuelva la decisión y el trabajo de cada elemento. Con hermanos,
 * la rama que debería cortar ("si el pedido no existe, terminar") no corta
 * nada de las otras, porque cada Loop recorre la lista por su cuenta.
 *
 * Esta regla es estructural y verificable, así que va a las rondas correctivas
 * con la instrucción concreta de cómo tiene que quedar.
 */

const isLoop = (n: FlowNode) =>
  String(
    (n.data?.config as { actionType?: unknown } | undefined)?.actionType ?? ""
  ) === "Loop";

export function loopSource(node: FlowNode): string {
  return String(
    (node.data?.config as { source?: unknown } | undefined)?.source ?? ""
  ).trim();
}

/** Etiquetas de los Loops que comparten la misma lista de origen. */
export function siblingLoopGroups(
  nodes: FlowNode[]
): { source: string; labels: string[] }[] {
  const bySource = new Map<string, string[]>();
  for (const node of nodes) {
    if (!isLoop(node)) {
      continue;
    }
    const source = loopSource(node);
    if (!source) {
      continue;
    }
    const key = source.toLowerCase();
    const label = String(node.data?.label ?? node.id);
    bySource.set(key, [...(bySource.get(key) ?? []), label]);
  }
  return [...bySource]
    .filter(([, labels]) => labels.length > 1)
    .map(([source, labels]) => ({ source, labels }));
}

export function siblingLoopError(nodes: FlowNode[]): string | null {
  const groups = siblingLoopGroups(nodes);
  if (!groups.length) {
    return null;
  }
  const group = groups[0];
  const rest =
    groups.length > 1
      ? ` (y ${groups.length - 1} grupo${groups.length === 2 ? "" : "s"} más así)`
      : "";
  return `grafo: hay ${group.labels.length} Loops hermanos sobre la misma lista (${group.labels.join(", ")})${rest}; dejá UN solo Loop que envuelva la decisión y el trabajo de cada elemento, con las ramas adentro del Loop, no en Loops separados sobre la misma lista`;
}
