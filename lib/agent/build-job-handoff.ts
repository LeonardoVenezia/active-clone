import "server-only";
import {
  activeBuildJob,
  type BuildJobState,
  createBuildJob,
} from "@/lib/agent/build-job";
import type { FlowEdge, FlowNode } from "@/lib/flow-validator";

/**
 * Red de seguridad: un armado que se disparó por un camino que la ruta no
 * reconoció como build llega al tope del request. En vez de cerrar en PARCIAL,
 * lo que ya está en el lienzo se pasa a un trabajo en segundo plano y sigue
 * ahí, con el techo propio y sin depender del navegador.
 */
export async function handoffToBackground(input: {
  userId: string;
  workflowId: string;
  instruction: string;
  past: { role: "user" | "assistant"; content: string }[];
  nodes: FlowNode[];
  edges: FlowEdge[];
  name: string;
  planText: string;
  draftMode: boolean;
  initialIds: string[];
  startedEmpty: boolean;
}): Promise<string | null> {
  const running = await activeBuildJob(input.workflowId, input.userId);
  if (running) {
    return running.id;
  }
  const state: BuildJobState = {
    nodes: input.nodes,
    edges: input.edges,
    name: input.name,
    planText: input.planText,
    past: input.past.slice(-40),
    draftMode: input.draftMode,
    startedEmpty: input.startedEmpty,
    initialIds: input.initialIds,
    skipFirstPass: true,
    touched: true,
    errors: [],
    rounds: [],
    timedOut: false,
    stepCapped: false,
    interrupted: false,
    closeReason: "handoff",
    connect: null,
    form: null,
    usage: { passes: 0, modelCalls: 0 },
  };
  const job = await createBuildJob({
    userId: input.userId,
    workflowId: input.workflowId,
    instruction: input.instruction,
    state,
  });
  const { start } = await import("workflow/api");
  const { buildJobWorkflow } = await import("@/lib/agent/build-job.workflow");
  await start(buildJobWorkflow, [job.id]);
  return job.id;
}
