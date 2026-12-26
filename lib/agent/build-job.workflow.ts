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

function capMs(): number {
  const fromEnv = Number(process.env.BUILD_JOB_CAP_MS);
  return fromEnv > 0 ? fromEnv : DEFAULT_CAP_MS;
}

export async function buildJobWorkflow(jobId: string) {
  "use workflow";
  try {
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
  const { runFirstPass, runCorrectivePass, runGuidePass, computeErrors } =
    await import("@/lib/agent/build-job-engine");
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
    engine: { runFirstPass, runCorrectivePass, runGuidePass, computeErrors },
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
    await engine.runGuidePass(ctx, state);
  }
  const text = currentText();

  const missingLines =
    state.touched && state.errors.length ? pendingForUser(state.errors) : "";
  const missing = missingLinesFor(state, pendingForUser);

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

  const finalText =
    `${text.trim()}${notice}`.trim() ||
    "No pude armar nada esta vez. Tu pedido quedó guardado; decime cómo seguimos.";

  if (state.touched) {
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
      elapsedMs: Date.now() - new Date(job.createdAt).getTime(),
    })
  );
  return { status };
}

buildJobFirstStep.maxRetries = 0;
buildJobCorrectiveStep.maxRetries = 0;
buildJobFinishStep.maxRetries = 0;
buildJobFailStep.maxRetries = 0;
