/**
 * Las dos salidas de un Condition.
 *
 * Idioma viejo: todas las aristas salen sin handle. Si la condición es
 * verdadera corren TODOS los hijos en paralelo; si es falsa no corre ninguno.
 * Idioma nuevo: cada arista sale por el handle "true" o "false" y corre sólo la
 * rama que coincide con el resultado.
 *
 * El motor y los exportadores leen esta misma regla, para que el código
 * exportado no haga otra cosa que la corrida real.
 */

export type ConditionBranch = "true" | "false";

export type ConditionEdge = {
  source: string;
  target: string;
  sourceHandle?: string | null;
};

export type ConditionSplit = {
  /** Ninguna arista declara handle: es un flujo del idioma viejo. */
  legacy: boolean;
  /** Hijos que corren cuando la condición es verdadera. */
  onTrue: string[];
  /** Hijos que corren cuando la condición es falsa. */
  onFalse: string[];
};

export type ConditionTargets = ConditionSplit & {
  /** Hijos que corren con este resultado. */
  active: string[];
  /** Hijos que no corren (su rama no salió). */
  inactive: string[];
};

/** Sin handle (o con un handle que no conocemos) la arista es del idioma viejo: cuenta como "true". */
export function edgeConditionBranch(edge: {
  sourceHandle?: string | null;
}): ConditionBranch {
  return edge.sourceHandle === "false" ? "false" : "true";
}

export function splitConditionEdges(
  edges: readonly ConditionEdge[],
  nodeId: string
): ConditionSplit {
  const outgoing = edges.filter((edge) => edge.source === nodeId);
  const legacy = !outgoing.some(
    (edge) => edge.sourceHandle === "true" || edge.sourceHandle === "false"
  );
  const onTrue: string[] = [];
  const onFalse: string[] = [];
  for (const edge of outgoing) {
    if (legacy || edgeConditionBranch(edge) === "true") {
      onTrue.push(edge.target);
    } else {
      onFalse.push(edge.target);
    }
  }
  return { legacy, onTrue: unique(onTrue), onFalse: unique(onFalse) };
}

/** Qué hijos corren y cuáles no para un resultado concreto. */
export function conditionTargets(
  edges: readonly ConditionEdge[],
  nodeId: string,
  result: boolean
): ConditionTargets {
  const split = splitConditionEdges(edges, nodeId);
  return {
    ...split,
    active: result ? split.onTrue : split.onFalse,
    inactive: result ? split.onFalse : split.onTrue,
  };
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}
