/**
 * Modelo del editor de pasos internos de un Loop.
 *
 * Los pasos viven en `config.steps` (una cadena lineal, como los lee el motor y
 * los valida `lib/flow-validator.ts`); un paso puede ser a su vez un Loop, que
 * lleva sus propios `steps` y su `as` adentro de su `config`.
 *
 * Todo acá son funciones puras sobre la config del nodo: el editor de la UI
 * sólo llama a estas y vuelve a guardar el resultado. Nada de esto toca el
 * motor, el validador ni el export.
 */

/**
 * Tope de anidado. Es el mismo número que `MAX_LOOP_DEPTH` de `lib/loop-budget.ts`
 * (el que aplica el motor); se repite acá para que este módulo no importe nada y
 * se pueda probar con `node --test`. `tests/agent/loop-budget.test.ts` verifica
 * que los dos números coincidan.
 */
export const DEFAULT_MAX_LOOP_DEPTH = 3;

export type LoopStep = {
  id: string;
  actionType: string;
  config: Record<string, unknown>;
  label?: string;
};

const LOOP = "Loop";
const CONDITION = "Condition";
const FORMULA = "Fórmula";

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const kebab = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "paso";

/** Los pasos de un Loop, ya normalizados (los que no tienen forma de paso se descartan). */
export function readLoopSteps(
  config: Record<string, unknown> | undefined
): LoopStep[] {
  const raw = asRecord(config).steps;
  if (!Array.isArray(raw)) {
    return [];
  }
  const steps: LoopStep[] = [];
  for (const [i, item] of raw.entries()) {
    const s = asRecord(item);
    const actionType = typeof s.actionType === "string" ? s.actionType : "";
    const id = typeof s.id === "string" && s.id ? s.id : `step-${i + 1}`;
    const step: LoopStep = { id, actionType, config: asRecord(s.config) };
    if (typeof s.label === "string" && s.label) {
      step.label = s.label;
    }
    steps.push(step);
  }
  return steps;
}

/** Devuelve la config del Loop con estos pasos, sin tocar el resto de sus claves. */
export function writeLoopSteps(
  config: Record<string, unknown> | undefined,
  steps: LoopStep[]
): Record<string, unknown> {
  return {
    ...asRecord(config),
    steps: steps.map((s) => ({ ...s, config: { ...s.config } })),
  };
}

/** Id kebab único dentro de este Loop (el motor y el validador lo exigen). */
export function makeStepId(actionType: string, existing: LoopStep[]): string {
  const base = kebab(actionType || "paso");
  const taken = new Set(existing.map((s) => s.id));
  if (!taken.has(base)) {
    return base;
  }
  let n = 2;
  while (taken.has(`${base}-${n}`)) {
    n += 1;
  }
  return `${base}-${n}`;
}

/** Agrega un paso al final. Devuelve la config nueva y el paso creado. */
export function addStep(
  config: Record<string, unknown> | undefined,
  actionType: string,
  stepConfig: Record<string, unknown> = {}
): { config: Record<string, unknown>; step: LoopStep } {
  const steps = readLoopSteps(config);
  const step: LoopStep = {
    id: makeStepId(actionType, steps),
    actionType,
    config: { ...stepConfig },
  };
  return { config: writeLoopSteps(config, [...steps, step]), step };
}

/**
 * Borra un paso. El último no se borra: el validador exige al menos uno, así que
 * la UI recibe el motivo en vez de dejar el Loop en un estado que no valida.
 */
export function removeStep(
  config: Record<string, unknown> | undefined,
  stepId: string
): { config: Record<string, unknown>; removed: boolean; reason?: string } {
  const steps = readLoopSteps(config);
  if (!steps.some((s) => s.id === stepId)) {
    return {
      config: asRecord(config),
      removed: false,
      reason: "Ese paso ya no está en el Loop.",
    };
  }
  if (steps.length === 1) {
    return {
      config: asRecord(config),
      removed: false,
      reason:
        "El Loop necesita al menos un paso: borralo entero si no lo querés.",
    };
  }
  return {
    config: writeLoopSteps(
      config,
      steps.filter((s) => s.id !== stepId)
    ),
    removed: true,
  };
}

/** Mueve un paso una posición arriba o abajo dentro del mismo nivel. */
export function moveStep(
  config: Record<string, unknown> | undefined,
  stepId: string,
  direction: "up" | "down"
): { config: Record<string, unknown>; moved: boolean } {
  const steps = readLoopSteps(config);
  const index = steps.findIndex((s) => s.id === stepId);
  if (index === -1) {
    return { config: asRecord(config), moved: false };
  }
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= steps.length) {
    return { config: asRecord(config), moved: false };
  }
  const next = [...steps];
  const [step] = next.splice(index, 1);
  next.splice(target, 0, step);
  return { config: writeLoopSteps(config, next), moved: true };
}

/** Duplica un paso justo debajo, con id nuevo (la config se copia en profundidad). */
export function duplicateStep(
  config: Record<string, unknown> | undefined,
  stepId: string
): { config: Record<string, unknown>; step?: LoopStep } {
  const steps = readLoopSteps(config);
  const index = steps.findIndex((s) => s.id === stepId);
  if (index === -1) {
    return { config: asRecord(config) };
  }
  const source = steps[index];
  const copy: LoopStep = {
    // El id sale del original ("a-2"), no de la acción: así se sigue la huella
    // del paso que se copió.
    id: makeStepId(source.id || source.actionType || "paso", steps),
    actionType: source.actionType,
    config: JSON.parse(JSON.stringify(source.config ?? {})) as Record<
      string,
      unknown
    >,
  };
  if (source.label) {
    copy.label = source.label;
  }
  const next = [...steps];
  next.splice(index + 1, 0, copy);
  return { config: writeLoopSteps(config, next), step: copy };
}

/**
 * Nombre del ítem (`as`). Vacío lo borra: un Loop sin anidar no lo necesita, y
 * uno con un Loop adentro lo exige (lo rechaza el validador, no un default).
 */
export function setAlias(
  config: Record<string, unknown> | undefined,
  alias: string
): Record<string, unknown> {
  const { as: _omit, ...rest } = asRecord(config);
  const clean = alias.trim();
  return clean ? { ...rest, as: clean } : rest;
}

export type StepWarning = { stepId: string; message: string };

const depthOf = (steps: LoopStep[]): number => {
  let max = 1;
  for (const step of steps) {
    if (step.actionType !== LOOP) {
      continue;
    }
    max = Math.max(max, 1 + depthOf(readLoopSteps(step.config)));
  }
  return max;
};

const containsLoop = (steps: LoopStep[]): boolean =>
  steps.some((s) => s.actionType === LOOP);

/** Problemas del Loop interno de un paso, en palabras del usuario. */
function loopStepProblems(
  cfg: Record<string, unknown>,
  depth: number,
  maxDepth: number
): string[] {
  const out: string[] = [];
  const inner = readLoopSteps(cfg);
  if (typeof cfg.source !== "string" || !cfg.source.trim()) {
    out.push("Falta decir sobre qué lista se repite.");
  }
  if (inner.length === 0) {
    out.push("El Loop de adentro no tiene pasos.");
  }
  if (depth + 1 > maxDepth) {
    out.push(`No se puede anidar más de ${maxDepth} Loops.`);
  }
  if (containsLoop(inner) && !(typeof cfg.as === "string" && cfg.as.trim())) {
    out.push(
      "Falta el nombre del ítem para que los pasos de adentro lean este."
    );
  }
  return out;
}

const isFilled = (value: unknown): boolean =>
  typeof value === "string" && value.trim().length > 0;

/** Problemas de un paso, en palabras del usuario. */
function stepProblems(
  step: LoopStep,
  depth: number,
  maxDepth: number
): string[] {
  const cfg = step.config;
  if (!step.actionType) {
    return ["Falta elegir la acción del paso."];
  }
  if (step.actionType === LOOP) {
    return loopStepProblems(cfg, depth, maxDepth);
  }
  if (step.actionType === CONDITION) {
    return isFilled(cfg.condition) ? [] : ["Falta la condición."];
  }
  if (step.actionType === FORMULA) {
    return isFilled(cfg.expression) ? [] : ["Falta la fórmula."];
  }
  return Object.keys(cfg).length === 0 ? ["El paso está sin configurar."] : [];
}

/**
 * Avisos del Loop entero, contando los de los Loops de adentro: es el número que
 * muestra la tarjeta cerrada en el lienzo.
 */
export function loopWarnings(
  config: Record<string, unknown> | undefined,
  maxDepth: number = DEFAULT_MAX_LOOP_DEPTH
): { count: number; items: StepWarning[] } {
  const walk = (steps: LoopStep[], depth: number): StepWarning[] => {
    const out: StepWarning[] = [];
    for (const step of steps) {
      for (const message of stepProblems(step, depth, maxDepth)) {
        out.push({ stepId: step.id, message });
      }
      if (step.actionType === LOOP) {
        out.push(...walk(readLoopSteps(step.config), depth + 1));
      }
    }
    return out;
  };
  const items: StepWarning[] = [];
  const own = asRecord(config);
  const ownSteps = readLoopSteps(own);
  // El Loop que contiene otro Loop tiene que nombrar su ítem: si no, los pasos
  // de adentro no pueden leerlo. Es un aviso del nodo, no de un paso.
  if (
    containsLoop(ownSteps) &&
    !(typeof own.as === "string" && own.as.trim())
  ) {
    items.push({
      stepId: "",
      message:
        "Falta el nombre del ítem para que los pasos de adentro lean este.",
    });
  }
  items.push(...walk(ownSteps, 0));
  return { count: items.length, items };
}

/**
 * Avisos de un paso puntual, para la fila: los suyos y cuantos hay adentro de un
 * Loop anidado (que se muestran en el bloque de adentro, pero la fila del padre
 * los cuenta).
 */
export function stepWarnings(
  config: Record<string, unknown> | undefined,
  stepId: string,
  depth = 0,
  maxDepth: number = DEFAULT_MAX_LOOP_DEPTH
): { messages: string[]; nested: number } {
  const step = readLoopSteps(config).find((s) => s.id === stepId);
  if (!step) {
    return { messages: [], nested: 0 };
  }
  const messages = stepProblems(step, depth, maxDepth);
  let nested = 0;
  if (step.actionType === LOOP) {
    const walk = (steps: LoopStep[], level: number): number => {
      let count = 0;
      for (const inner of steps) {
        count += stepProblems(inner, level, maxDepth).length;
        if (inner.actionType === LOOP) {
          count += walk(readLoopSteps(inner.config), level + 1);
        }
      }
      return count;
    };
    nested = walk(readLoopSteps(step.config), depth + 1);
  }
  return { messages, nested };
}

/** Si este Loop puede contener otro Loop (profundidad del motor). */
export function canNestLoop(
  config: Record<string, unknown> | undefined,
  maxDepth: number = DEFAULT_MAX_LOOP_DEPTH
): boolean {
  return depthOf(readLoopSteps(config)) < maxDepth;
}
