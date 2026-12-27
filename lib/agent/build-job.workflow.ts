import type { BuildJob, BuildJobState } from "@/lib/agent/build-job";
import {
  type BuildJobStatus,
  isStructuralError,
  shouldRunAnotherRound,
} from "@/lib/agent/build-job-view";

/**
 * Armado en segundo plano.
 *
 * El trabajo vive en `workflow_build_jobs` y avanza en pasos durables: pasada
 * inicial, hasta tres rondas correctivas y guía. Cada paso es una invocación
 * acotada (240 s), así que el techo total (900 s por defecto) se consigue
 * encadenando pasos. Cerrar la pestaña no lo mata: el workflow no depende del
 * request que lo arrancó.
 */

export const MAX_ROUNDS = 3;
const STEP_CAP_MS = 240_000;
const DEFAULT_CAP_MS = 900_000;
const CATALOG_APP_LINE = /^- ([a-z0-9_-]+) \(/gm;
const LEADING_DASH = /^- /;
const TRAILING_PAREN = / \($/;
const APP_ALIAS: Record<string, string> = {
  googledrive: "(drive)",
  googlesheets: "(sheets|planilla)",
};

function capMs(): number {
  const fromEnv = Number(process.env.BUILD_JOB_CAP_MS);
  return fromEnv > 0 ? fromEnv : DEFAULT_CAP_MS;
}

export async function buildJobWorkflow(jobId: string) {
  "use workflow";
  try {
    await buildJobSkeletonStep(jobId);
    // Sin OK del usuario no se toca el lienzo: el trabajo queda esperando.
    if (!(await buildJobApprovalStep(jobId))) {
      return;
    }
    let next = await buildJobFirstStep(jobId);
    let guard = 0;
    while (next === "corrective" && guard < MAX_ROUNDS) {
      next = await buildJobCorrectiveStep(jobId);
      guard += 1;
    }
    await buildJobFinishStep(jobId);
  } catch {
    // Nunca a medias en silencio: si el proceso se cae, el trabajo se cierra dicho.
    await buildJobFailStep(jobId);
  }
}

export async function buildJobFailStep(
  jobId: string
): Promise<{ status: string }> {
  "use step";
  const { getBuildJob, finishBuildJob, saveBuildText } = await import(
    "@/lib/agent/build-job"
  );
  const { append } = await import("@/lib/workflow-chat");
  const job = await getBuildJob(jobId);
  if (!job) {
    return { status: "missing" };
  }
  const text = `${job.text.trim() ? `${job.text.trim()}\n\n` : ""}El armado se cortó por un error interno. Lo que quedó en el lienzo es lo último que alcancé a armar; decime si querés que lo retome.`;
  await saveBuildText(job.id, text);
  await append(job.userId, job.workflowId, "assistant", text).catch(() => null);
  await finishBuildJob(job.id, {
    status: "failed",
    missing: ["el armado se cortó por un error interno"],
    result: {
      validation: job.state.errors,
      timedOut: job.state.timedOut,
      interrupted: true,
      closeReason: "crashed",
    },
  });
  return { status: "failed" };
}

async function makeCtx(job: BuildJob, deadline: number) {
  const {
    runFirstPass,
    runCorrectivePass,
    runGuidePass,
    runSkeletonPass,
    computeErrors,
  } = await import("@/lib/agent/build-job-engine");
  const {
    saveBuildState,
    saveBuildText,
    setBuildPhase,
    isBuildCancelRequested,
  } = await import("@/lib/agent/build-job");
  const [{ catalogText }, { selectRoutes }] = await Promise.all([
    import("@/lib/agent/capabilities"),
    import("@/lib/model-select"),
  ]);
  const selection = selectRoutes(undefined, job.userId);
  if (!selection.ok) {
    throw new Error(selection.error);
  }
  const catalog = await catalogText(job.userId).catch(
    () => "Catalog unavailable right now."
  );
  const apps = new Set<string>([
    "formula",
    "condition",
    "http",
    "loop",
    ...(catalog.match(CATALOG_APP_LINE) ?? []).map((l) =>
      l.replace(LEADING_DASH, "").replace(TRAILING_PAREN, "")
    ),
    "gmail",
    "googlesheets",
    "googledrive",
    "googledocs",
    "notion",
    "airtable",
    "hubspot",
    "jira",
    "outlook",
    "slack",
  ]);
  const requestApps = [
    "gmail",
    "slack",
    "googlesheets",
    "googledrive",
    "tiendanube",
    "mercadopago",
    "mercadolibre",
    "notion",
    "airtable",
  ].filter((a) => new RegExp(APP_ALIAS[a] ?? a, "i").test(job.instruction));
  let text = job.text;
  let lastWrite = 0;
  let lastShapeWrite = 0;
  const ctx = {
    jobId: job.id,
    userId: job.userId,
    workflowId: job.workflowId,
    instruction: job.instruction,
    selection,
    catalog,
    stepCapMs: STEP_CAP_MS,
    deadline,
    apps,
    requestApps,
    onText: (delta: string) => {
      text += delta;
      const now = Date.now();
      if (now - lastWrite > 1200) {
        lastWrite = now;
        saveBuildText(job.id, text).catch(() => null);
      }
    },
    onState: async (state: BuildJobState) => {
      await saveBuildState(job.id, state);
      await saveBuildText(job.id, text);
    },
    onPhase: async (
      phase: Parameters<typeof setBuildPhase>[2],
      status: Parameters<typeof setBuildPhase>[1]
    ) => {
      await setBuildPhase(job.id, status, phase);
    },
    onOp: () => {
      const now = Date.now();
      if (now - lastShapeWrite < 2500) {
        return;
      }
      lastShapeWrite = now;
      saveBuildState(job.id, job.state).catch(() => null);
    },
    shouldCancel: () => isBuildCancelRequested(job.id),
  };
  return {
    ctx,
    currentText: () => text,
    engine: {
      runFirstPass,
      runCorrectivePass,
      runGuidePass,
      runSkeletonPass,
      computeErrors,
    },
  };
}

function outOfTime(deadline: number): boolean {
  return Date.now() > deadline - 20_000;
}

function shape(state: BuildJobState): string {
  return JSON.stringify([
    state.nodes.map((n) => [n.id, n.data?.config]),
    state.edges,
  ]);
}

/**
 * Paso del esqueleto: su propia invocación, con su propio tope.
 *
 * Va separado del primer paso a propósito: compartir los 240 s con el armado
 * dejaba al modelo sin tiempo para construir, y el trabajo cerraba vacío.
 */
export async function buildJobSkeletonStep(
  jobId: string
): Promise<{ accepted: boolean }> {
  "use step";
  const { getBuildJob, saveBuildState } = await import("@/lib/agent/build-job");
  const job = await getBuildJob(jobId);
  if (!job) {
    return { accepted: false };
  }
  if (job.state.skipFirstPass || job.cancelRequested || job.state.outline) {
    return { accepted: !!job.state.outline };
  }
  const deadline = new Date(job.createdAt).getTime() + capMs();
  if (Date.now() > deadline) {
    return { accepted: false };
  }
  const { ctx, engine } = await makeCtx(job, deadline);
  const state = await engine.runSkeletonPass(ctx, job.state);
  await saveBuildState(job.id, state);
  return { accepted: !!state.outline };
}

/**
 * La parada de la aprobación: el esqueleto aceptado se muestra en palabras y el
 * armado no sigue hasta que el usuario contesta. Ver docs/esqueleto-primero.md.
 */
export async function buildJobApprovalStep(jobId: string): Promise<boolean> {
  "use step";
  const { getBuildJob, markAwaitingApproval } = await import(
    "@/lib/agent/build-job"
  );
  const { approvalMessage } = await import("@/lib/agent/build-approval");
  const job = await getBuildJob(jobId);
  if (!job) {
    return false;
  }
  if (job.cancelRequested) {
    return false;
  }
  if (job.state.approvalMode === "direct") {
    return true;
  }
  // Sin esqueleto aceptado no hay nada que aprobar: sigue el camino de siempre.
  if (!job.state.outline) {
    return true;
  }
  await markAwaitingApproval(
    job.id,
    approvalMessage(job.state.outline),
    job.state
  );
  console.info(
    "[ai-build-job-approval]",
    JSON.stringify({ jobId: job.id, asked: true })
  );
  return false;
}

/**
 * El usuario contestó "dale": se arma desde el esqueleto guardado, sin volver a
 * planear. "Cambiá algo" vuelve al esqueleto con la corrección. "Armalo
 * directo" salta la pregunta. Nunca se reescribe el esqueleto aprobado.
 */
export async function resumeApprovedBuild(input: {
  jobId: string;
  answer: "approve" | "direct" | "change";
  text: string;
  userId: string;
  workflowId: string;
}): Promise<string | null> {
  const { getBuildJob, createBuildJob, resolveApproval } = await import(
    "@/lib/agent/build-job"
  );
  const old = await getBuildJob(input.jobId);
  if (!old) {
    return null;
  }
  const past = [
    ...old.state.past,
    { role: "user" as const, content: input.text },
  ].slice(-40);
  const keep = input.answer !== "change";
  const state: BuildJobState = {
    ...old.state,
    past,
    approvalFrom: old.id,
    approvalMode: keep ? "direct" : "ask",
    ...(keep ? {} : { skeleton: undefined, outline: undefined }),
  };
  await resolveApproval(old.id, "resumed", old.state);
  const job = await createBuildJob({
    userId: input.userId,
    workflowId: input.workflowId,
    instruction: keep ? old.instruction : input.text,
    state,
  });
  const { start } = await import("workflow/api");
  const { buildJobWorkflow: correrTrabajo } = await import(
    "@/lib/agent/build-job.workflow"
  );
  await start(correrTrabajo, [job.id]);
  return job.id;
}

export async function buildJobFirstStep(
  jobId: string
): Promise<"corrective" | "finish"> {
  "use step";
  const { getBuildJob, finishBuildJob, saveBuildState, setBuildPhase } =
    await import("@/lib/agent/build-job");
  const job = await getBuildJob(jobId);
  if (!job) {
    return "finish";
  }
  const deadline = new Date(job.createdAt).getTime() + capMs();
  if (job.cancelRequested) {
    await finishBuildJob(job.id, {
      status: "canceled",
      missing: [],
      result: {
        validation: job.state.errors,
        timedOut: false,
        interrupted: false,
        closeReason: "canceled",
      },
    });
    return "finish";
  }
  if (Date.now() > deadline) {
    await finishBuildJob(job.id, {
      status: "partial",
      missing: ["el armado llegó al tope de tiempo sin terminar"],
      result: {
        validation: job.state.errors,
        timedOut: true,
        interrupted: false,
        closeReason: "cap-reached",
      },
    });
    return "finish";
  }
  await setBuildPhase(
    job.id,
    "running",
    job.state.skipFirstPass ? "checking" : "first"
  );
  const { ctx, engine } = await makeCtx(job, deadline);
  let state = job.state;
  if (state.skipFirstPass) {
    state.errors = engine.computeErrors(ctx, state);
    await saveBuildState(job.id, state);
  } else {
    state = await engine.runFirstPass(ctx, state);
  }
  if (!state.touched) {
    return "finish";
  }
  const decision = shouldRunAnotherRound({
    roundsDone: 0,
    maxRounds: MAX_ROUNDS,
    errorsBefore: state.errors.length,
    errorsAfter: state.errors.length,
    remaining: state.errors,
    graphChanged: true,
    outOfTime: outOfTime(deadline),
  });
  return decision.run ? "corrective" : "finish";
}

export async function buildJobCorrectiveStep(
  jobId: string
): Promise<"corrective" | "finish"> {
  "use step";
  const { getBuildJob, saveBuildState, isBuildCancelRequested } = await import(
    "@/lib/agent/build-job"
  );
  const job = await getBuildJob(jobId);
  if (!job) {
    return "finish";
  }
  const deadline = new Date(job.createdAt).getTime() + capMs();
  if (job.cancelRequested || (await isBuildCancelRequested(job.id))) {
    return "finish";
  }
  if (outOfTime(deadline)) {
    return "finish";
  }
  const { ctx, engine } = await makeCtx(job, deadline);
  const before = shape(job.state);
  const errorsBefore = job.state.errors.length;
  const state = await engine.runCorrectivePass(
    ctx,
    job.state,
    job.state.rounds.length + 1
  );
  const changed = shape(state) !== before;
  const errorsAfter = state.errors.length;
  const decision = shouldRunAnotherRound({
    roundsDone: state.rounds.length + 1,
    maxRounds: MAX_ROUNDS,
    errorsBefore,
    errorsAfter,
    remaining: state.errors,
    graphChanged: changed,
    outOfTime: outOfTime(deadline),
  });
  state.rounds = [
    ...state.rounds,
    {
      round: state.rounds.length + 1,
      errorsBefore,
      errorsAfter,
      changed,
      reason: decision.reason,
    },
  ];
  await saveBuildState(job.id, state);
  return decision.run ? "corrective" : "finish";
}

const MISSING_PREFIX = /^-\s*/;
const MISSING_HEADER = /^qué falta:$/i;

type LayoutFn = (
  nodes: Array<{ id: string }>,
  edges: Array<{ source: string; target: string }>
) => Map<string, { x: number; y: number }>;

function hasTypeMarker(c: Record<string, unknown>): boolean {
  return (
    typeof c.actionType === "string" ||
    typeof c.triggerType === "string" ||
    typeof c.scheduleCron === "string" ||
    typeof c.cron === "string"
  );
}

// Lienzo: posiciones y limpieza de marcadores, igual que en el armado del request.
function prepareCanvas(state: BuildJobState, layoutPositions: LayoutFn): void {
  if (state.startedEmpty && state.nodes.length) {
    const pos = layoutPositions(state.nodes, state.edges);
    for (const n of state.nodes) {
      const p = pos.get(n.id);
      if (p) {
        (n as { position?: unknown }).position = p;
      }
    }
  }
  for (const n of state.nodes) {
    const c = n.data?.config;
    if (c?.placeholder === true && hasTypeMarker(c)) {
      c.placeholder = undefined;
    }
  }
}

function missingLinesFor(
  state: BuildJobState,
  pendingForUser: (errors: string[]) => string
): string[] {
  if (!(state.touched && state.errors.length)) {
    return [];
  }
  return pendingForUser(state.errors)
    .split("\n")
    .map((l) => l.replace(MISSING_PREFIX, "").trim())
    .filter((l) => l && !MISSING_HEADER.test(l));
}

function partialNotice(state: BuildJobState, missingLines: string): string {
  let why = "";
  if (state.interrupted) {
    why = " (se cortó una llamada al modelo)";
  } else if (state.timedOut) {
    why = " (llegó al tiempo límite)";
  } else if (state.stepCapped) {
    why = " (se cortó una pasada antes de terminar)";
  }
  let unresolved = "";
  if (state.errors.length) {
    const plural = state.errors.length === 1 ? "" : "s";
    unresolved = `, ${state.errors.length} punto${plural} sin resolver`;
  }
  const tail = missingLines ? `\n\n${missingLines}` : "";
  return `\n\nEstado del armado: PARCIAL${why}${unresolved}. Lo que sigue describe lo que quedó en el lienzo; puede no cumplir todo lo pedido.${tail}\n\nPara seguir: pedime que lo corrija de nuevo, o tocá «Deshacer último cambio» para volver a como estaba.`;
}

function finalStatus(
  state: BuildJobState,
  canceled: boolean,
  text: string
): BuildJobStatus {
  if (canceled) {
    return "canceled";
  }
  if (!state.touched) {
    // Un pedido que terminó siendo sólo conversación no es un armado fallido.
    return text.trim() ? "done" : "failed";
  }
  if (state.interrupted || state.timedOut || state.errors.length) {
    return "partial";
  }
  return "done";
}

type EngineBundle = Awaited<ReturnType<typeof makeCtx>>;

/**
 * Colapso determinista: corre DESPUÉS de la última ronda. Si el modelo no juntó
 * los Loops hermanos, lo hacemos nosotros; si no queda limpio, se descarta el
 * colapso y se avisa, nunca se entrega a medias.
 */
async function collapseAfterRounds(args: {
  ctx: EngineBundle["ctx"];
  engine: EngineBundle["engine"];
  state: BuildJobState;
  jobId: string;
}): Promise<void> {
  const { ctx, engine, state, jobId } = args;
  const { collapseSiblingLoops } = await import("@/lib/agent/loop-collapse");
  const before = {
    nodes: state.nodes,
    edges: state.edges,
    errors: state.errors,
  };
  const r = collapseSiblingLoops(state.nodes, state.edges);
  if (r.kind === "refused") {
    state.collapseNote = `No pude juntar los pasos que se repiten por pedido en un solo Loop (${r.reason}), así que lo dejé como estaba.`;
    return;
  }
  if (r.kind !== "collapsed") {
    return;
  }
  state.nodes = r.nodes;
  state.edges = r.edges;
  state.errors = engine.computeErrors(ctx, state);
  const stillSiblings = state.errors.some((e) => e.includes("Loops hermanos"));
  if (stillSiblings) {
    state.nodes = before.nodes;
    state.edges = before.edges;
    state.errors = before.errors;
    state.collapseNote =
      "Junté los pasos que se repetían por pedido en un solo Loop, pero el chequeo no quedó limpio, así que dejé el flujo como estaba.";
    return;
  }
  state.collapsed = {
    removed: r.removed,
    into: r.survivorLabel,
    movedSteps: r.movedSteps,
  };
  console.info(
    "[ai-build-job-collapse]",
    JSON.stringify({ jobId, ...state.collapsed })
  );
}

function buildNotice(args: {
  canceled: boolean;
  state: BuildJobState;
  missingLines: string;
}): string {
  const { canceled, state, missingLines } = args;
  let notice = "";
  if (canceled) {
    notice =
      "\n\nCancelaste el armado. Dejé en el lienzo lo que ya estaba hecho; si querés, lo retomo.";
  } else if (
    state.touched &&
    (state.interrupted || state.timedOut || state.errors.length)
  ) {
    notice = partialNotice(state, missingLines);
  } else if (state.touched) {
    notice =
      "\n\nQuedó todo en el lienzo. Revisalo y pedime los cambios que quieras.";
  }
  if (state.collapseNote) {
    notice = `${notice}\n\n${state.collapseNote}`;
  }
  return notice;
}

async function persistCanvas(
  job: BuildJob,
  state: BuildJobState
): Promise<void> {
  const { db } = await import("@/lib/db");
  const { workflows } = await import("@/lib/db/schema");
  const { and, eq } = await import("drizzle-orm");
  await db
    .update(workflows)
    .set({
      ...(state.name ? { name: state.name.slice(0, 100) } : {}),
      nodes: state.nodes,
      edges: state.edges,
      updatedAt: new Date(),
    })
    .where(
      and(eq(workflows.id, job.workflowId), eq(workflows.userId, job.userId))
    );
}

export async function buildJobFinishStep(
  jobId: string
): Promise<{ status: string }> {
  "use step";
  const [
    {
      getBuildJob,
      finishBuildJob,
      saveBuildState,
      saveBuildText,
      setBuildPhase,
    },
    { pendingForUser },
    { layoutPositions },
    { append },
  ] = await Promise.all([
    import("@/lib/agent/build-job"),
    import("@/lib/agent/pending-summary"),
    import("@/lib/auto-layout"),
    import("@/lib/workflow-chat"),
  ]);
  const job = await getBuildJob(jobId);
  if (!job) {
    return { status: "missing" };
  }
  const deadline = new Date(job.createdAt).getTime() + capMs();
  const state = job.state;
  const canceled = job.cancelRequested;
  // El techo es del trabajo, no de una pasada: sólo es "tiempo límite" si se agotó el presupuesto total.
  state.timedOut = state.timedOut || Date.now() > deadline;

  prepareCanvas(state, layoutPositions);

  const { ctx, currentText, engine } = await makeCtx(
    { ...job, state },
    deadline
  );
  if (state.touched && !canceled) {
    await collapseAfterRounds({ ctx, engine, state, jobId: job.id });
  }
  if (state.touched && !canceled) {
    await engine.runGuidePass(ctx, state);
  }
  const text = currentText();

  const missingLines =
    state.touched && state.errors.length ? pendingForUser(state.errors) : "";
  const missing = missingLinesFor(state, pendingForUser);

  const notice = buildNotice({ canceled, state, missingLines });

  const outlineLine = state.outline
    ? `Así lo pensé armar:\n${state.outline}\n\n`
    : "";
  const finalText =
    `${outlineLine}${text.trim()}${notice}`.trim() ||
    "No pude armar nada esta vez. Tu pedido quedó guardado; decime cómo seguimos.";

  if (state.touched) {
    await persistCanvas(job, state);
  }
  await saveBuildText(job.id, finalText);
  await saveBuildState(job.id, state);
  await setBuildPhase(job.id, "running", "saving");
  await append(job.userId, job.workflowId, "assistant", finalText);

  const status = finalStatus(state, canceled, text);
  await finishBuildJob(job.id, {
    status,
    missing,
    result: {
      validation: state.errors,
      timedOut: state.timedOut,
      interrupted: state.interrupted,
      closeReason: state.closeReason,
    },
  });
  console.info(
    "[ai-build-job]",
    JSON.stringify({
      jobId: job.id,
      status,
      rounds: state.rounds,
      passes: state.usage.passes,
      modelCalls: state.usage.modelCalls,
      nodes: state.nodes.length,
      errors: state.errors.length,
      structuralLeft: state.errors.filter(isStructuralError).length,
      collapsed: state.collapsed ?? null,
      collapseNote: state.collapseNote ?? null,
      elapsedMs: Date.now() - new Date(job.createdAt).getTime(),
    })
  );
  return { status };
}

buildJobSkeletonStep.maxRetries = 0;
buildJobFirstStep.maxRetries = 0;
buildJobCorrectiveStep.maxRetries = 0;
buildJobFinishStep.maxRetries = 0;
buildJobFailStep.maxRetries = 0;
