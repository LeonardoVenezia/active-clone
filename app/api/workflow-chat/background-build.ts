import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { NextResponse } from "next/server";
import {
  activeBuildJob,
  type BuildJobState,
  createBuildJob,
} from "@/lib/agent/build-job";
import { append } from "@/lib/workflow-chat";

/**
 * Arranca el armado fuera del request.
 *
 * El request sólo crea el trabajo y dispara el workflow; el chat recibe el id y
 * sigue el estado por /api/workflow-chat/build. Así cerrar la pestaña, recargar
 * o un request lento dejan de matar el armado.
 */
export async function startBackgroundBuild(input: {
  userId: string;
  workflowId: string;
  instruction: string;
  past: { role: "user" | "assistant"; content: string }[];
  canvas: { nodes: unknown[]; edges: unknown[] } | null;
  draftMode: boolean;
}): Promise<Response> {
  const running = await activeBuildJob(input.workflowId, input.userId);
  if (running) {
    return NextResponse.json(
      {
        error:
          "Ya hay un armado en curso en este flujo. Esperá a que termine o cancelalo.",
      },
      { status: 409 }
    );
  }
  const nodes = (input.canvas?.nodes ?? []) as BuildJobState["nodes"];
  const edges = (input.canvas?.edges ?? []) as BuildJobState["edges"];
  const state: BuildJobState = {
    nodes,
    edges,
    name: "",
    planText: "",
    past: input.past.slice(-40),
    draftMode: input.draftMode,
    startedEmpty: nodes.every((n) => n.data?.config?.placeholder === true),
    initialIds: nodes.map((n) => n.id),
    skipFirstPass: false,
    touched: false,
    stepCapped: false,
    errors: [],
    rounds: [],
    timedOut: false,
    interrupted: false,
    closeReason: "no-build",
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
  try {
    const { start } = await import("workflow/api");
    const { buildJobWorkflow } = await import("@/lib/agent/build-job.workflow");
    await start(buildJobWorkflow, [job.id]);
  } catch (e) {
    console.error(
      "[build-job] no pude arrancar el workflow",
      e instanceof Error ? e.message : "unknown"
    );
    return NextResponse.json(
      {
        error:
          "No pude arrancar el armado en segundo plano. Probá de nuevo en un momento.",
      },
      { status: 503 }
    );
  }
  const message = "Dale, lo armo. Te muestro acá cómo va.";
  await append(input.userId, input.workflowId, "assistant", message).catch(
    () => null
  );
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ type: "text-start", id: "t1" });
        writer.write({ type: "text-delta", id: "t1", delta: message });
        writer.write({ type: "text-end", id: "t1" });
        writer.write({ type: "data-build-job", data: { id: job.id } });
        writer.write({
          type: "data-chat-result",
          data: { buildJobId: job.id, unified: true },
        });
      },
    }),
  });
}
