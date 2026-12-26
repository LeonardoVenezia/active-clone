import type { BuildJob, BuildJobState } from "@/lib/agent/build-job";
import { isStructuralError, shouldRunAnotherRound } from "@/lib/agent/build-job-view";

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

export async function buildJobFailStep(jobId: string): Promise<{ status: string }> {
  "use step";
  const { getBuildJob, finishBuildJob, saveBuildText } = await import("@/lib/agent/build-job");
  const { append } = await import("@/lib/workflow-chat");
  const job = await getBuildJob(jobId);
  if (!job) return { status: "missing" };
  const text = `${job.text.trim() ? `${job.text.trim()}\n\n` : ""}El armado se cortó por un error interno. Lo que quedó en el lienzo es lo último que alcancé a armar; decime si querés que lo retome.`;
  await saveBuildText(job.id, text);
  await append(job.userId, job.workflowId, "assistant", text).catch(() => undefined);
  await finishBuildJob(job.id, {
    status: "failed",
    missing: ["el armado se cortó por un error interno"],
    result: { validation: job.state.errors, timedOut: job.state.timedOut, interrupted: true, closeReason: "crashed" },
  });
  return { status: "failed" };
}

async function makeCtx(job: BuildJob, deadline: number) {
  const { runFirstPass, runCorrectivePass, runGuidePass, computeErrors } = await import("@/lib/agent/build-job-engine");
  const { saveBuildState, saveBuildText, setBuildPhase, isBuildCancelRequested } = await import("@/lib/agent/build-job");
  const [{ catalogText }, { selectRoutes }] = await Promise.all([
    import("@/lib/agent/capabilities"),
    import("@/lib/model-select"),
  ]);
  const selection = selectRoutes(undefined, job.userId);
  if (!selection.ok) throw new Error(selection.error);
  const catalog = await catalogText(job.userId).catch(() => "Catalog unavailable right now.");
  let text = job.text;
  let lastWrite = 0;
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
        void saveBuildText(job.id, text).catch(() => undefined);
      }
    },
    onState: async (state: BuildJobState) => {
      await saveBuildState(job.id, state);
      await saveBuildText(job.id, text);
    },
    onPhase: async (phase: Parameters<typeof setBuildPhase>[2], status: Parameters<typeof setBuildPhase>[1]) => {
      await setBuildPhase(job.id, status, phase);
    },
    shouldCancel: () => isBuildCancelRequested(job.id),
  };
  return { ctx, currentText: () => text, engine: { runFirstPass, runCorrectivePass, runGuidePass, computeErrors } };
}

function outOfTime(deadline: number): boolean {
  return Date.now() > deadline - 20_000;
}

function shape(state: BuildJobState): string {
  return JSON.stringify([state.nodes.map((n) => [n.id, n.data?.config]), state.edges]);
}

export async function buildJobFirstStep(jobId: string): Promise<"corrective" | "finish"> {
  "use step";
  const { getBuildJob, finishBuildJob, saveBuildState, setBuildPhase } = await import("@/lib/agent/build-job");
  const job = await getBuildJob(jobId);
  if (!job) return "finish";
  const deadline = new Date(job.createdAt).getTime() + capMs();
  if (job.cancelRequested) {
    await finishBuildJob(job.id, {
      status: "canceled",
      missing: [],
      result: { validation: job.state.errors, timedOut: false, interrupted: false, closeReason: "canceled" },
    });
    return "finish";
  }
  if (Date.now() > deadline) {
    await finishBuildJob(job.id, {
      status: "partial",
      missing: ["el armado llegó al tope de tiempo sin terminar"],
      result: { validation: job.state.errors, timedOut: true, interrupted: false, closeReason: "cap-reached" },
    });
    return "finish";
  }
  await setBuildPhase(job.id, "running", job.state.skipFirstPass ? "checking" : "first");
  const { ctx, engine } = await makeCtx(job, deadline);
  let state = job.state;
  if (state.skipFirstPass) {
    state.errors = engine.computeErrors(ctx, state);
    await saveBuildState(job.id, state);
  } else {
    state = await engine.runFirstPass(ctx, state);
  }
  if (!state.touched) return "finish";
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

export async function buildJobCorrectiveStep(jobId: string): Promise<"corrective" | "finish"> {
  "use step";
  const { getBuildJob, saveBuildState, isBuildCancelRequested } = await import("@/lib/agent/build-job");
  const job = await getBuildJob(jobId);
  if (!job) return "finish";
  const deadline = new Date(job.createdAt).getTime() + capMs();
  if (job.cancelRequested || (await isBuildCancelRequested(job.id))) return "finish";
  if (outOfTime(deadline)) return "finish";
  const { ctx, engine } = await makeCtx(job, deadline);
  const before = shape(job.state);
  const errorsBefore = job.state.errors.length;
  const state = await engine.runCorrectivePass(ctx, job.state, job.state.rounds.length + 1);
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
    { round: state.rounds.length + 1, errorsBefore, errorsAfter, changed, reason: decision.reason },
  ];
  await saveBuildState(job.id, state);
  return decision.run ? "corrective" : "finish";
}

export async function buildJobFinishStep(jobId: string): Promise<{ status: string }> {
  "use step";
  const [{ getBuildJob, finishBuildJob, saveBuildState, saveBuildText, setBuildPhase }, { pendingForUser }, { layoutPositions }, { append }] =
    await Promise.all([
      import("@/lib/agent/build-job"),
      import("@/lib/agent/pending-summary"),
      import("@/lib/auto-layout"),
      import("@/lib/workflow-chat"),
    ]);
  const job = await getBuildJob(jobId);
  if (!job) return { status: "missing" };
  const deadline = new Date(job.createdAt).getTime() + capMs();
  const state = job.state;
  const canceled = job.cancelRequested;

  // Lienzo: posiciones y limpieza de marcadores, igual que en el armado del request.
  if (state.startedEmpty && state.nodes.length) {
    const pos = layoutPositions(state.nodes, state.edges);
    for (const n of state.nodes) {
      const p = pos.get(n.id);
      if (p) (n as { position?: unknown }).position = p;
    }
  }
  for (const n of state.nodes) {
    const c = n.data?.config;
    if (
      c?.placeholder === true &&
      (typeof c.actionType === "string" ||
        typeof c.triggerType === "string" ||
        typeof c.scheduleCron === "string" ||
        typeof c.cron === "string")
    ) {
      delete c.placeholder;
    }
  }

  const { ctx, currentText, engine } = await makeCtx({ ...job, state }, deadline);
  if (state.touched && !canceled) {
    await engine.runGuidePass(ctx, state);
  }
  const text = currentText();

  const missingLines = state.touched && state.errors.length ? pendingForUser(state.errors) : "";
  const missing = missingLines
    .split("\n")
    .map((l) => l.replace(/^-\s*/, "").trim())
    .filter((l) => l && !/^qué falta:$/i.test(l));

  let notice = "";
  if (canceled) {
    notice =
      "\n\nCancelaste el armado. Dejé en el lienzo lo que ya estaba hecho; si querés, lo retomo.";
  } else if (state.touched && (state.interrupted || state.timedOut || state.errors.length)) {
    notice = `\n\nEstado del armado: PARCIAL${state.interrupted ? " (se cortó una llamada al modelo)" : state.timedOut ? " (llegó al tiempo límite)" : ""}${state.errors.length ? `, ${state.errors.length} punto${state.errors.length === 1 ? "" : "s"} sin resolver` : ""}. Lo que sigue describe lo que quedó en el lienzo; puede no cumplir todo lo pedido.${missingLines ? `\n\n${missingLines}` : ""}\n\nPara seguir: pedime que lo corrija de nuevo, o tocá «Deshacer último cambio» para volver a como estaba.`;
  } else if (state.touched) {
    notice = "\n\nQuedó todo en el lienzo. Revisalo y pedime los cambios que quieras.";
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
      .where(and(eq(workflows.id, job.workflowId), eq(workflows.userId, job.userId)));
  }
  await saveBuildText(job.id, finalText);
  await saveBuildState(job.id, state);
  await setBuildPhase(job.id, "running", "saving");
  await append(job.userId, job.workflowId, "assistant", finalText);

  const status = canceled
    ? "canceled"
    : !state.touched
      ? // Un pedido que terminó siendo sólo conversación no es un armado fallido.
        text.trim()
        ? "done"
        : "failed"
      : state.interrupted || state.timedOut || state.errors.length
        ? "partial"
        : "done";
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
