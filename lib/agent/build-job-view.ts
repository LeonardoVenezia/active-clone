import type { FlowEdge, FlowNode } from "@/lib/flow-validator";

/**
 * Armado en segundo plano: las piezas puras (fases, textos para el usuario y
 * cuándo corresponde otro armado). Sin base de datos y sin red, para poder
 * probarlas sin levantar la app.
 */

// Regex de intención: a nivel de módulo para no recompilarlas en cada turno.
const QUESTION_END = /\?\s*$/;
// Sin \b al final: en "sacá" el acento no es caracter de palabra y el límite no cierra.
// Sólo verbos que crean: quitar o cambiar algo necesita un lienzo con pasos (EDITS_RE).
const BUILD_VERB_RE =
  /(arm[aá]|cre[aá]|constru[ií]|hac[eé]|agreg[aá]|sum[aá])/i;
const EDITS_RE =
  /(agreg[aá]|sum[aá]|a[nñ]ad|sac[aá]|quit[aá]|borr[aá]|cambi[aá]|modific[aá]|renombr[aá]|reemplaz[aá]|mov[eé])/i;
const FLOW_RE = /\b(flujo|workflow|automatiz\w*|lienzo|canvas|bucle|loop)\b/i;
const SHAPE_RE =
  /\b(quiero|necesito|cuando|despu[eé]s|luego|si\s|por cada|todos los)\b/i;
const STRUCTURAL = /^(grafo|contrato):/;
const SEMANTIC = /^semántica:/;

export type BuildJobStatus =
  | "queued"
  | "running"
  | "done"
  | "partial"
  | "failed"
  | "canceled"
  | "awaiting_approval";

export type BuildJobPhase =
  | "queued"
  | "skeleton"
  | "first"
  | "checking"
  | "corrective"
  | "guide"
  | "saving"
  | "finished"
  | "approval";

/** Lo que se le muestra al usuario. Castellano, sin jerga y sin nombres de nodos. */
const PHASE_TEXT: Record<BuildJobPhase, string> = {
  queued: "Preparando el armado",
  skeleton: "Pensando la estructura",
  first: "Armando el flujo en el lienzo",
  checking: "Revisando lo que armé",
  corrective: "Corrigiendo lo que no cerraba",
  guide: "Terminando de revisar",
  saving: "Guardando en el lienzo",
  finished: "Terminado",
  approval: "Esperando tu OK",
};

export function phaseLabel(phase: BuildJobPhase): string {
  return PHASE_TEXT[phase] ?? PHASE_TEXT.first;
}

/** Texto corto y concreto de lo que está pasando ahora mismo. */
export function phaseDetail(input: {
  phase: BuildJobPhase;
  nodes: number;
  round?: number;
  maxRounds?: number;
  status: BuildJobStatus;
}): string {
  const pasos = input.nodes === 1 ? "1 paso" : `${input.nodes} pasos`;
  switch (input.phase) {
    case "skeleton":
      return "Definiendo qué va adentro de qué";
    case "queued":
      return "Ya arranco.";
    case "first":
      return input.nodes ? `${pasos} en el lienzo` : "Leyendo el pedido";
    case "checking":
      return input.nodes ? `Revisando ${pasos}` : "Revisando";
    case "corrective":
      return `Corrección ${input.round ?? 1}${input.maxRounds ? ` de ${input.maxRounds}` : ""} · ${pasos}`;
    case "guide":
      return `Repasando el resultado · ${pasos}`;
    case "approval":
      return "No toco el lienzo hasta que me digas";
    case "saving":
      return `Guardando ${pasos}`;
    case "finished": {
      if (input.status === "canceled") {
        return "Lo dejé como estaba cuando lo cancelaste";
      }
      if (input.status === "partial") {
        return "Quedó incompleto: abajo te digo qué falta";
      }
      return "Listo";
    }
    default:
      return pasos;
  }
}

export type PublicBuildJob = {
  id: string;
  status: BuildJobStatus;
  phase: BuildJobPhase;
  phaseLabel: string;
  detail: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
  name: string;
  text: string;
  /** La forma en palabras: se muestra arriba del contador y queda en el historial. */
  outline: string;
  missing: string[];
  rounds: number;
  elapsedMs: number;
  canCancel: boolean;
  result: {
    validation: string[];
    timedOut: boolean;
    interrupted: boolean;
    closeReason: string;
  } | null;
};

const ACTIVE: BuildJobStatus[] = ["queued", "running"];

export function isActiveStatus(status: BuildJobStatus): boolean {
  return ACTIVE.includes(status);
}

export function canCancelStatus(status: BuildJobStatus): boolean {
  return status === "queued" || status === "running";
}

/**
 * ¿Este mensaje pide un armado (y por lo tanto va al proceso en segundo plano)?
 * Los datos que la ruta ya calculó se pasan tal cual para no duplicar reglas.
 */
export function isBuildTurn(input: {
  text: string;
  canvasNodes: number;
  explicitBuildIntent: boolean;
  recentlyConfirmedPlan: boolean;
}): boolean {
  const t = input.text.trim();
  if (!t) {
    return false;
  }
  if (input.explicitBuildIntent || input.recentlyConfirmedPlan) {
    return true;
  }
  const isQuestion = t.startsWith("¿") || QUESTION_END.test(t);
  if (isQuestion) {
    return false;
  }
  if (input.canvasNodes > 0 && EDITS_RE.test(t)) {
    return true;
  }
  // "Sí, dale: Gmail, Slack… Armá el flujo así": el verbo puede estar en el
  // medio de una respuesta a las preguntas del chat, que es como contesta casi
  // todo el mundo. Un pedido corto con verbo de armado va al proceso.
  if (t.length <= 600 && BUILD_VERB_RE.test(t)) {
    return true;
  }
  // Un pedido largo que describe un flujo entero: el usuario no dice "armá",
  // cuenta lo que quiere que pase.
  return t.length >= 220 && FLOW_RE.test(t) && SHAPE_RE.test(t);
}

export function isStructuralError(error: string): boolean {
  return STRUCTURAL.test(error) || SEMANTIC.test(error);
}

/**
 * Cuántas rondas correctivas tiene sentido correr.
 *
 * La primera ronda se corre siempre que haya errores. Después sólo se insiste
 * si la ronda anterior arregló algo (menos errores) y lo que queda es de
 * estructura o de conexión de datos: esos se cierran corrigiendo. Los huecos de
 * contenido (por ejemplo una condición que pregunta otra cosa que lo pedido) no
 * se arreglan repitiendo la misma pasada, así que se informan al usuario.
 */
export function shouldRunAnotherRound(input: {
  roundsDone: number;
  maxRounds: number;
  errorsBefore: number;
  errorsAfter: number;
  remaining: string[];
  graphChanged: boolean;
  outOfTime: boolean;
}): { run: boolean; reason: string } {
  if (input.outOfTime) {
    return { run: false, reason: "sin-tiempo" };
  }
  if (!input.errorsAfter) {
    return { run: false, reason: "limpio" };
  }
  if (input.roundsDone >= input.maxRounds) {
    return { run: false, reason: "tope-de-rondas" };
  }
  if (input.roundsDone === 0) {
    return { run: true, reason: "primera-ronda" };
  }
  if (input.errorsAfter >= input.errorsBefore) {
    return { run: false, reason: "no-arreglo-nada" };
  }
  if (!input.graphChanged) {
    return { run: false, reason: "no-cambio-el-lienzo" };
  }
  if (!input.remaining.some(isStructuralError)) {
    return { run: false, reason: "solo-huecos-de-contenido" };
  }
  return { run: true, reason: "quedan-errores-de-estructura" };
}

export function buildJobView(row: {
  id: string;
  status: BuildJobStatus;
  phase: BuildJobPhase;
  nodes: FlowNode[];
  edges: FlowEdge[];
  name: string;
  text: string;
  /** La forma en palabras: se muestra arriba del contador y queda en el historial. */
  outline?: string;
  missing: string[];
  rounds: number;
  createdAt: string;
  finishedAt: string | null;
  result: {
    validation: string[];
    timedOut: boolean;
    interrupted: boolean;
    closeReason: string;
  } | null;
}): PublicBuildJob {
  const end = row.finishedAt ? new Date(row.finishedAt).getTime() : Date.now();
  return {
    id: row.id,
    status: row.status,
    phase: row.phase,
    phaseLabel: phaseLabel(row.phase),
    detail: phaseDetail({
      phase: row.phase,
      nodes: row.nodes.length,
      round: row.rounds,
      maxRounds: 3,
      status: row.status,
    }),
    nodes: row.nodes,
    edges: row.edges,
    name: row.name,
    text: row.text,
    outline: row.outline ?? "",
    missing: row.missing,
    rounds: row.rounds,
    elapsedMs: Math.max(0, end - new Date(row.createdAt).getTime()),
    canCancel: canCancelStatus(row.status),
    result: row.result,
  };
}
