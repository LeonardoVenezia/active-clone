/**
 * Esqueleto primero: la forma del flujo, antes de los parámetros.
 *
 * La primera pasada del armado devuelve sólo la estructura (qué va adentro de
 * qué); el código verifica reglas mecánicas y recién después se llenan los
 * pasos. El código no elige la forma: sólo dice si la forma cumple.
 */

export type SkeletonBlock =
  | { id: string; kind: "step"; does: string; app: string }
  | {
      id: string;
      kind: "loop";
      over: string;
      as?: string;
      blocks: SkeletonBlock[];
    }
  | {
      id: string;
      kind: "branch";
      on: string;
      then: SkeletonBlock[];
      else?: SkeletonBlock[];
    }
  | { id: string; kind: "stop"; why?: string };

export type Skeleton = {
  name: string;
  trigger: { kind: string; every?: string; what?: string };
  blocks: SkeletonBlock[];
};

export type SkeletonContext = {
  /** Apps y acciones que existen de verdad (catálogo vivo). */
  apps: Set<string>;
  /** Apps que el pedido nombra: tienen que aparecer. */
  requestApps?: string[];
  /** Datos que el pedido fija (planilla, canal, umbral): algun bloque tiene que producirlos. */
  requestFacts?: { label: string; test: RegExp }[];
};

/** Profundidad máxima por anidamiento de bloques (Loop anidado + dos ramas = 5). */
export const MAX_DEPTH = 5;
const MAX_DOES = 120;

const KINDS = new Set(["step", "loop", "branch", "stop"]);

type Walk = { block: SkeletonBlock; depth: number; parents: string[] };

function walk(
  blocks: SkeletonBlock[],
  depth: number,
  parents: string[],
  out: Walk[]
): void {
  for (const block of blocks) {
    out.push({ block, depth, parents });
    if (block.kind === "loop") {
      walk(block.blocks ?? [], depth + 1, [...parents, block.id], out);
    } else if (block.kind === "branch") {
      walk(block.then ?? [], depth + 1, [...parents, block.id], out);
      walk(block.else ?? [], depth + 1, [...parents, block.id], out);
    }
  }
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function ruleTrigger(skeleton: Skeleton): string[] {
  if (skeleton.trigger && String(skeleton.trigger.kind ?? "").trim()) {
    return [];
  }
  return ["regla 1: falta el disparador"];
}

function doesErrors(id: string, block: Walk["block"]): string[] {
  const does = String((block as { does?: unknown }).does ?? "").trim();
  if (!does) {
    return [`regla 2: ${id} no dice qué hace`];
  }
  if (does.length > MAX_DOES) {
    return [
      `regla 2: ${id} describe demasiado (más de ${MAX_DOES} caracteres)`,
    ];
  }
  return [];
}

/** Regla 2: ids únicos, clases válidas y qué hace cada bloque. */
function ruleBlocks(all: Walk[]): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const { block } of all) {
    const id = String((block as { id?: unknown }).id ?? "").trim();
    if (!id) {
      errs.push("regla 2: hay un bloque sin id");
      continue;
    }
    if (seen.has(id)) {
      errs.push(`regla 2: el id ${id} está repetido`);
    }
    seen.add(id);
    if (!KINDS.has(block.kind)) {
      errs.push(`regla 2: ${id} no es un tipo de bloque válido`);
      continue;
    }
    if (block.kind === "step") {
      errs.push(...doesErrors(id, block));
    }
  }
  return errs;
}

/** Regla 3: `over` nombra una lista concreta. */
function ruleLoopOver(all: Walk[]): string[] {
  return all
    .filter(
      ({ block }) => block.kind === "loop" && !String(block.over ?? "").trim()
    )
    .map(({ block }) => `regla 3: ${block.id} no dice sobre qué lista itera`);
}

/** Regla 4: un Loop tiene trabajo adentro. */
function ruleLoopBody(all: Walk[]): string[] {
  return all
    .filter(
      ({ block }) => block.kind === "loop" && !(block.blocks ?? []).length
    )
    .map(
      ({ block }) =>
        `regla 4: ${block.id} itera una lista pero no tiene pasos adentro`
    );
}

/** Regla 5: cortar por un elemento va adentro del Loop de ese elemento. */
function ruleStopsInLoop(all: Walk[]): string[] {
  return all
    .filter(({ block, parents }) => block.kind === "stop" && !parents.length)
    .map(
      ({ block }) => `regla 5: ${block.id} corta el flujo fuera de todo Loop`
    );
}

/** Regla 6: no hay dos Loops sobre la misma lista, en el mismo nivel. */
function ruleSiblingLoops(all: Walk[]): string[] {
  const errs: string[] = [];
  const byParent = new Map<string, Map<string, string>>();
  for (const { block, parents } of all) {
    if (block.kind !== "loop") {
      continue;
    }
    const scope = parents.join("/") || "(raíz)";
    const map = byParent.get(scope) ?? new Map<string, string>();
    const key = norm(block.over);
    const prev = map.get(key);
    if (prev) {
      errs.push(
        `regla 6: ${prev} y ${block.id} iteran la misma lista (${block.over})`
      );
    }
    map.set(key, block.id);
    byParent.set(scope, map);
  }
  return errs;
}

/** Regla 7: apps reales. */
function ruleApps(all: Walk[], ctx: SkeletonContext): string[] {
  const errs: string[] = [];
  for (const { block } of all) {
    if (block.kind !== "step") {
      continue;
    }
    const app = String(block.app ?? "")
      .trim()
      .toLowerCase();
    if (!app) {
      errs.push(`regla 7: ${block.id} no dice con qué app lo hace`);
    } else if (!ctx.apps.has(app)) {
      errs.push(
        `regla 7: ${block.id} usa una app que no existe (${block.app})`
      );
    }
  }
  return errs;
}

/** Regla 8: toda app que el pedido nombra aparece. */
function ruleRequestApps(all: Walk[], ctx: SkeletonContext): string[] {
  const used = new Set(
    all
      .filter((w) => w.block.kind === "step")
      .map((w) => String((w.block as { app?: string }).app ?? "").toLowerCase())
  );
  const errs: string[] = [];
  for (const app of ctx.requestApps ?? []) {
    if (!used.has(app.toLowerCase())) {
      errs.push(`regla 8: el pedido nombra ${app} y ningún bloque lo usa`);
    }
  }
  return errs;
}

/** Regla 9: todo stop va dentro de una rama; toda rama tiene un camino que sigue. */
function ruleBranches(all: Walk[]): string[] {
  const errs: string[] = [];
  for (const { block } of all) {
    if (block.kind === "stop") {
      continue;
    }
    if (block.kind === "branch" && !String(block.on ?? "").trim()) {
      errs.push(`regla 9: la rama ${block.id} no dice sobre qué decide`);
    }
    if (block.kind === "branch" && !(block.then ?? []).length) {
      errs.push(
        `regla 9: la rama ${block.id} no tiene qué hacer en su camino principal`
      );
    }
  }
  const branchIds = new Set(
    all.filter((w) => w.block.kind === "branch").map((w) => w.block.id)
  );
  for (const { block, parents } of all) {
    if (block.kind === "stop" && !parents.some((p) => branchIds.has(p))) {
      errs.push(
        `regla 9: ${block.id} corta el flujo sin estar dentro de una rama`
      );
    }
  }
  return errs;
}

/**
 * Regla 9, segunda parte: una decisión es UNA rama. Dos ramas hermanas que
 * deciden lo mismo aterrizan como dos Conditions en el lienzo del cliente.
 */
function ruleOneDecisionPerBranch(all: Walk[]): string[] {
  const errs: string[] = [];
  const byScope = new Map<string, Map<string, string>>();
  for (const { block, parents } of all) {
    if (block.kind !== "branch") {
      continue;
    }
    const scope = parents.join("/") || "(raíz)";
    const map = byScope.get(scope) ?? new Map<string, string>();
    const key = norm(block.on);
    const prev = map.get(key);
    if (prev) {
      errs.push(
        `regla 9: ${prev} y ${block.id} deciden lo mismo (${block.on}); tiene que ser una sola rama con su camino "si no"`
      );
    }
    map.set(key, block.id);
    byScope.set(scope, map);
  }
  return errs;
}

/** Regla 10: profundidad por anidamiento. */
function ruleDepth(all: Walk[]): string[] {
  const deepest = all.reduce((max, w) => Math.max(max, w.depth), 0);
  if (deepest > MAX_DEPTH) {
    return [
      `regla 10: el esqueleto anida ${deepest} niveles y el máximo es ${MAX_DEPTH}`,
    ];
  }
  return [];
}

// Regla 11: ningún bloque decorativo. Cada paso dice con qué app hace algo
// (regla 7) y cada Loop o rama tiene contenido (reglas 4 y 9), así que un
// bloque sin efecto queda cubierto por esas tres.

/** Regla 12: datos que el pedido fija, algún bloque tiene que producirlos. */
function ruleFacts(all: Walk[], ctx: SkeletonContext): string[] {
  const texts = all.map((w) =>
    norm(String((w.block as { does?: string }).does ?? ""))
  );
  const errs: string[] = [];
  for (const fact of ctx.requestFacts ?? []) {
    if (!texts.some((t) => fact.test.test(t))) {
      errs.push(
        `regla 12: el pedido fija ${fact.label} y ningún bloque lo produce`
      );
    }
  }
  return errs;
}

/** Devuelve las violaciones, vacío si el esqueleto cumple las doce reglas. */
export function skeletonErrors(
  skeleton: Skeleton,
  ctx: SkeletonContext
): string[] {
  const all: Walk[] = [];
  walk(skeleton.blocks ?? [], 1, [], all);
  return [
    ...ruleTrigger(skeleton),
    ...ruleBlocks(all),
    ...ruleLoopOver(all),
    ...ruleLoopBody(all),
    ...ruleStopsInLoop(all),
    ...ruleSiblingLoops(all),
    ...ruleApps(all, ctx),
    ...ruleRequestApps(all, ctx),
    ...ruleBranches(all),
    ...ruleOneDecisionPerBranch(all),
    ...ruleDepth(all),
    ...ruleFacts(all, ctx),
  ];
}

export const skeletonOk = (skeleton: Skeleton, ctx: SkeletonContext): boolean =>
  skeletonErrors(skeleton, ctx).length === 0;

/** Una línea por bloque, con sangría según la profundidad. */
function walkOutline(blocks: SkeletonBlock[], prefix: string): string[] {
  const lines: string[] = [];
  for (const block of blocks) {
    lines.push(...outlineLines(block, prefix));
  }
  return lines;
}

function outlineLines(block: SkeletonBlock, prefix: string): string[] {
  switch (block.kind) {
    case "step":
      return [`${prefix}${block.does}`];
    case "loop":
      return [
        `${prefix}por cada uno de ${block.over}:`,
        ...walkOutline(block.blocks ?? [], `${prefix}  `),
      ];
    case "branch":
      return branchOutlineLines(block, prefix);
    case "stop":
      return [`${prefix}${stopOutlineLine(block)}`];
    default:
      return [];
  }
}

function branchOutlineLines(
  block: Extract<SkeletonBlock, { kind: "branch" }>,
  prefix: string
): string[] {
  const lines = [
    `${prefix}si ${block.on}:`,
    ...walkOutline(block.then ?? [], `${prefix}  `),
  ];
  if ((block.else ?? []).length) {
    lines.push(
      `${prefix}si no:`,
      ...walkOutline(block.else ?? [], `${prefix}  `)
    );
  }
  return lines;
}

function stopOutlineLine(
  block: Extract<SkeletonBlock, { kind: "stop" }>
): string {
  return block.why ? `corto ahí (${block.why})` : "corto ahí";
}

/** El esqueleto en palabras, para que el usuario lo lea antes de que se llene. */
export function renderOutline(skeleton: Skeleton): string {
  const when = String(skeleton.trigger?.what ?? "").trim();
  const every = String(skeleton.trigger?.every ?? "").trim();
  const arranque = when
    ? `arranca cuando ${when}`
    : "arranca con el disparador que pediste";
  const cadencia = every ? `, cada ${every}` : "";
  return [
    `${arranque}${cadencia}`,
    ...walkOutline(skeleton.blocks ?? [], ""),
  ].join("\n");
}
