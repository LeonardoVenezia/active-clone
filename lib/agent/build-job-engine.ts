import "server-only";
import {
  type ModelMessage,
  stepCountIs,
  streamText,
  type ToolSet,
  tool,
} from "ai";
import { z } from "zod";
import { PROMPT } from "@/app/api/workflow-chat/unified";
import {
  computeFlowErrors,
  createBuildTools,
  fixFormulaRefsIn,
  getSystemPrompt,
  lineageFacts,
  type Shadow,
} from "@/lib/agent/build-core";
import type { BuildJobState } from "@/lib/agent/build-job";
import type { BuildJobPhase, BuildJobStatus } from "@/lib/agent/build-job-view";
import {
  type ConnStatus,
  canonicalApp,
  connectionStatuses,
  connectOutcome,
} from "@/lib/agent/capabilities";
import {
  renderOutline,
  type Skeleton,
  skeletonErrors,
} from "@/lib/agent/skeleton";
import { branchLandingErrors } from "@/lib/agent/skeleton-landing";
import type { Selection } from "@/lib/model-select";
import { languageModel } from "@/lib/model-select";
import { discoverComposio } from "@/plugins/composio/steps/catalog";

/**
 * El mismo agente que arma en el request, pero corriendo fuera de él.
 *
 * Acá vive una sola pasada del agente por invocación (la inicial, una
 * correctiva o la guía), para que el workflow pueda partirlas en pasos
 * durables: una función de Vercel no puede pasar de 300 s, así que el techo
 * alto se consigue encadenando pasos, no estirando uno.
 */

export type BuildEngineCtx = {
  jobId: string;
  userId: string;
  workflowId: string;
  instruction: string;
  selection: Extract<Selection, { ok: true }>;
  catalog: string;
  stepCapMs: number;
  deadline: number;
  onText: (delta: string) => void;
  onState: (state: BuildJobState) => Promise<void> | void;
  onPhase: (
    phase: BuildJobPhase,
    status: BuildJobStatus
  ) => Promise<void> | void;
  /** Se llama en cada operación sobre el lienzo: mantiene vivo el contador de pasos. */
  onOp?: () => void;
  shouldCancel: () => Promise<boolean>;
  /** Apps reales del catálogo, para verificar el esqueleto. */
  apps?: Set<string>;
  /** Apps que el pedido nombra. */
  requestApps?: string[];
};

const MAX_PASS_TOKENS = 8192;

function canvasDesc(state: BuildJobState): string {
  if (!state.nodes.length) {
    return "The canvas is empty.";
  }
  return `EXISTING CANVAS (edit these, keep their ids; do not recreate):\n${state.nodes
    .map(
      (n) =>
        `- ${n.id}: ${JSON.stringify({ label: n.data?.label, config: n.data?.config }).slice(0, 600)}`
    )
    .join(
      "\n"
    )}\nEdges: ${state.edges.map((e) => `${e.source}->${e.target}`).join(", ") || "none"}`;
}

function systemFor(ctx: BuildEngineCtx, state: BuildJobState): string {
  return `${PROMPT}\n\nBUILDER RULES (how nodes, ids, templates and configs must look when you build):\n${getSystemPrompt("", "tools", { canAsk: false })}\n\nExternal apps (Composio) are discovered live: when the flow needs an app that is not native, use find_external_apps and lookup_app_actions BEFORE planning with it. Use only slugs those tools returned; if they are unavailable, say what is missing.\n\n${ctx.catalog}\n\n${canvasDesc(state)}${state.draftMode ? "\n\nDRAFT MODE IS ON for this conversation." : ""}`;
}

function toolsFor(ctx: BuildEngineCtx, state: BuildJobState) {
  const shadow = state as unknown as Shadow;
  const buildTools = createBuildTools(shadow, {
    noAsk: true,
    onName: (name) => {
      state.name = name;
    },
    onOp: () => {
      state.touched = true;
      ctx.onOp?.();
    },
  });
  return {
    ...buildTools,
    start_build: tool({
      description:
        "Declare the COMPLETE agreed flow before building or editing the canvas. Call once, first, then build with the other tools in the same turn.",
      inputSchema: z.object({ plan: z.string().min(10).max(4000) }),
      execute: ({ plan }) => {
        state.planText = plan;
        return {
          ok: true,
          note: "Now build it: set_name, add_node for each step, connect, update_parameters.",
        };
      },
    }),
    find_external_apps: tool({
      description:
        "Search the live catalog of external apps (Composio toolkits) by keyword.",
      inputSchema: z.object({ search: z.string().min(2).max(60) }),
      execute: async ({ search }) => {
        try {
          const r = await discoverComposio({
            catalog: "toolkits",
            search,
          } as Parameters<typeof discoverComposio>[0]);
          return {
            apps: (r.items ?? []).slice(0, 12).map((t) => ({
              slug: String((t as { slug?: unknown }).slug ?? ""),
              name: String((t as { name?: unknown }).name ?? ""),
              description: String(
                (t as { meta?: { description?: unknown } }).meta?.description ??
                  ""
              ).slice(0, 120),
            })),
          };
        } catch (e) {
          return {
            ok: false,
            error: e instanceof Error ? e.message : "catalog unavailable",
          };
        }
      },
    }),
    lookup_app_actions: tool({
      description:
        "List the real actions of one external (Composio) app: exact slugs and required parameters.",
      inputSchema: z.object({ toolkit: z.string().min(2).max(60) }),
      execute: async ({ toolkit }) => {
        try {
          const r = await discoverComposio({
            catalog: "tools",
            toolkit,
          } as Parameters<typeof discoverComposio>[0]);
          const slug = toolkit.toLowerCase();
          const actions = (r.items ?? []).map((t) => {
            const ip =
              (
                t as {
                  input_parameters?: {
                    properties?: Record<string, { type?: string }>;
                    required?: string[];
                  };
                }
              ).input_parameters ?? {};
            return {
              toolkit: slug,
              slug: String((t as { slug?: unknown }).slug),
              name: (t as { name?: unknown }).name,
              description: String(
                (t as { description?: unknown }).description ?? ""
              ).slice(0, 120),
              required: ip.required ?? [],
              params: Object.keys(ip.properties ?? {})
                .slice(0, 12)
                .map(
                  (k) => `${k}:${String(ip.properties?.[k]?.type ?? "any")}`
                ),
            };
          });
          let list = actions;
          while (JSON.stringify(list).length > 14_000 && list.length > 1) {
            list = list.slice(0, Math.floor(list.length * 0.8));
          }
          return {
            toolkit: slug,
            count: actions.length,
            shown: list.length,
            actions: list,
          };
        } catch (e) {
          return {
            ok: false,
            error: e instanceof Error ? e.message : "catalog unavailable",
          };
        }
      },
    }),
    show_form: tool({
      description:
        "Ask for several concrete details at once with a small form card (1-4 field labels).",
      inputSchema: z.object({
        title: z.string().min(2).max(80),
        fields: z.array(z.string().min(2).max(80)).min(1).max(4),
        offer_create: z.boolean().optional(),
      }),
      execute: ({ title, fields, offer_create }) => {
        state.form = {
          title,
          fields: fields.map((l, k) => ({ key: `f${k}`, label: l })),
          offerCreate: !!offer_create,
        };
        return { shown: true };
      },
    }),
    request_connection: tool({
      description:
        "Show the connect card for one app the flow needs and is not connected yet. The app checks the real status itself.",
      inputSchema: z.object({ app: z.string().min(2).max(40) }),
      execute: async ({ app }) => {
        if (state.draftMode) {
          return {
            shown: false,
            reason: "draft mode: do not ask to connect now",
          };
        }
        if (state.connect) {
          return {
            shown: false,
            reason: "a connection card is already shown; one at a time",
          };
        }
        const o = await connectOutcome(ctx.userId, app);
        if (o.kind === "card") {
          state.connect = o.card;
          return { shown: true, note: "A card is shown below your message." };
        }
        if (o.kind === "already_connected") {
          return { shown: false, reason: "already connected, continue" };
        }
        if (o.kind === "manual") {
          return {
            shown: false,
            reason: `${o.name} connects from the Connections page.`,
          };
        }
        if (o.kind === "pending") {
          return { shown: false, reason: "connection is still finishing" };
        }
        if (o.kind === "check_failed") {
          return {
            shown: false,
            reason: "could not verify the status; offer to retry",
          };
        }
        return { shown: false, reason: "unknown app, not available" };
      },
    }),
  };
}

function budgetFor(ctx: BuildEngineCtx): number {
  return Math.max(5000, Math.min(ctx.stepCapMs, ctx.deadline - Date.now()));
}

/** Una pasada del modelo. El texto sólo se muestra cuando `visible`. */
async function runPass(
  ctx: BuildEngineCtx,
  state: BuildJobState,
  messages: ModelMessage[],
  opts: {
    visible: boolean;
    tools: ToolSet;
    maxSteps: number;
    maxTokens?: number;
  }
): Promise<{
  messages: ModelMessage[];
  failed: boolean;
  capHit: boolean;
  calls: number;
}> {
  const route = ctx.selection.routes[0];
  const abort = new AbortController();
  const budget = budgetFor(ctx);
  const timer = setTimeout(() => abort.abort(), budget);
  let calls = 0;
  let failed = false;
  let lastCancelCheck = Date.now();
  const canceller = setInterval(async () => {
    if (Date.now() - lastCancelCheck < 4000) {
      return;
    }
    lastCancelCheck = Date.now();
    try {
      if (await ctx.shouldCancel()) {
        abort.abort();
      }
    } catch {
      /* la comprobación no debe cortar el armado */
    }
  }, 4000);
  try {
    const res = streamText({
      model: languageModel(route),
      system: systemFor(ctx, state),
      messages,
      tools: opts.tools,
      stopWhen: stepCountIs(opts.maxSteps),
      maxOutputTokens:
        opts.maxTokens ?? Math.max(route.maxTokens, MAX_PASS_TOKENS),
      temperature: 0.3,
      maxRetries: 0,
      abortSignal: abort.signal,
    });
    for await (const part of res.fullStream) {
      if (part.type === "error") {
        failed = true;
        break;
      }
      if (part.type === "tool-call") {
        calls += 1;
      }
      if (part.type === "text-delta" && part.text && opts.visible) {
        ctx.onText(part.text);
      }
    }
    let produced: ModelMessage[] = [];
    try {
      const response = await res.response;
      produced = response.messages as ModelMessage[];
    } catch {
      produced = [];
    }
    return { messages: produced, failed, capHit: abort.signal.aborted, calls };
  } finally {
    clearTimeout(timer);
    clearInterval(canceller);
  }
}

export function computeErrors(
  ctx: BuildEngineCtx,
  state: BuildJobState
): string[] {
  return [...computeCanvasErrors(ctx, state), ...landingErrors(state)];
}

/**
 * El esqueleto aprobado también se verifica contra el lienzo: si la forma no
 * aterrizó (una rama con "si no" que quedó como dos Conditions), entra como
 * error de grafo y la ronda correctiva lo arregla.
 */
function landingErrors(state: BuildJobState): string[] {
  if (!state.skeleton) {
    return [];
  }
  return branchLandingErrors(
    state.skeleton as Skeleton,
    state.nodes,
    state.edges
  );
}

function computeCanvasErrors(
  ctx: BuildEngineCtx,
  state: BuildJobState
): string[] {
  fixFormulaRefsIn(state as unknown as Shadow);
  const userRequest = [
    ...state.past.filter((m) => m.role === "user").map((m) => m.content),
    ctx.instruction,
  ].join("\n");
  return computeFlowErrors(state as unknown as Shadow, {
    composioCatalogMap: new Map(),
    sheetContracts: [],
    userPrompt: state.planText || ctx.instruction,
    userRequest,
    currentRequest: ctx.instruction,
    intentChecks: false,
  });
}

/**
 * Paso de esqueleto: la forma del flujo antes de tocar el lienzo.
 *
 * El modelo declara la estructura y el código la verifica con reglas
 * mecánicas. No espera al usuario: si el esqueleto queda aceptado, se muestra
 * en palabras y el armado sigue.
 */
export async function runSkeletonPass(
  ctx: BuildEngineCtx,
  state: BuildJobState
): Promise<BuildJobState> {
  await ctx.onPhase("skeleton", "running");
  const messages: ModelMessage[] = [
    ...state.past.map(
      (m) => ({ role: m.role, content: m.content }) as ModelMessage
    ),
    { role: "user", content: ctx.instruction },
    {
      role: "user",
      content: `[App step, not from the user] Before touching the canvas, declare the STRUCTURE of the flow with set_skeleton: one trigger plus nested blocks. Block kinds: step {id, kind:"step", does, app}, loop {id, kind:"loop", over, as, blocks}, branch {id, kind:"branch", on, then, else}, stop {id, kind:"stop", why}. No parameters, no formulas, no node configs yet: only the shape and what goes inside what. The app checks the shape and tells you what to fix.`,
    },
  ];
  const tools = {
    set_skeleton: tool({
      description:
        "Declare the flow structure (trigger + nested blocks) before building. No parameters yet.",
      inputSchema: z.object({ json: z.string().min(2) }),
      execute: ({ json }) => {
        let parsed: Skeleton;
        try {
          parsed = JSON.parse(json) as Skeleton;
        } catch (e) {
          return {
            ok: false,
            violations: ["el JSON no se puede leer"],
            note: e instanceof Error ? e.message : "bad json",
          };
        }
        const errs = skeletonErrors(parsed, {
          apps: ctx.apps ?? new Set<string>(),
          requestApps: ctx.requestApps,
        });
        if (errs.length) {
          return {
            ok: false,
            violations: errs,
            note: "Rewrite the skeleton with these violations fixed and call set_skeleton again.",
          };
        }
        state.skeleton = parsed;
        state.outline = renderOutline(parsed);
        return {
          ok: true,
          note: "Structure accepted. Do not build it in this step.",
        };
      },
    }),
  } as unknown as ToolSet;
  const r = await runPass(ctx, state, messages, {
    visible: false,
    tools,
    maxSteps: 3,
    maxTokens: 4096,
  });
  state.usage.passes += 1;
  state.usage.modelCalls += r.calls;
  if (r.capHit) {
    state.stepCapped = true;
  }
  if (state.outline) {
    console.info(
      "[ai-build-job-skeleton]",
      JSON.stringify({
        jobId: ctx.jobId,
        accepted: true,
        blocks: ((state.skeleton as Skeleton | undefined)?.blocks ?? []).length,
      })
    );
  } else {
    console.info(
      "[ai-build-job-skeleton]",
      JSON.stringify({ jobId: ctx.jobId, accepted: false })
    );
  }
  await ctx.onState(state);
  return state;
}

/** Pasada inicial: conversación y armado en el mismo turno, como en el request. */
export async function runFirstPass(
  ctx: BuildEngineCtx,
  state: BuildJobState
): Promise<BuildJobState> {
  await ctx.onPhase("first", "running");
  const messages: ModelMessage[] = [
    ...state.past.map(
      (m) => ({ role: m.role, content: m.content }) as ModelMessage
    ),
    { role: "user", content: ctx.instruction },
    ...(state.skeleton
      ? [
          {
            role: "user" as const,
            content: `[App step, not from the user] The user approved this structure. Build exactly this shape, in this order, with these blocks:\n${JSON.stringify(state.skeleton)}\n\nOutline the user saw:\n${state.outline ?? ""}\n\nDo not re-plan: no steps added, none left out. Build it now with the tools in this turn; do not ask for confirmation.`,
          },
        ]
      : []),
  ];
  const r = await runPass(ctx, state, messages, {
    visible: true,
    tools: toolsFor(ctx, state) as unknown as ToolSet,
    maxSteps: 30,
  });
  state.usage.passes += 1;
  state.usage.modelCalls += r.calls;
  state.interrupted = r.failed;
  state.stepCapped = r.capHit;
  // Vuelta desde un esqueleto aprobado: si no armó nada, una sola insistencia.
  // El usuario ya dijo que sí; preguntar otra vez sería devolverle el trabajo.
  if (state.approvalFrom && !state.touched && !r.failed && !r.capHit) {
    const retry = await runPass(
      ctx,
      state,
      [
        ...messages,
        {
          role: "user",
          content:
            "[App step, not from the user] You did not build anything. The user already approved this structure, so do not ask anything and do not re-plan: build it now with add_node and connect, following the approved blocks in order.",
        },
      ],
      {
        visible: false,
        tools: toolsFor(ctx, state) as unknown as ToolSet,
        maxSteps: 20,
      }
    );
    state.usage.passes += 1;
    state.usage.modelCalls += retry.calls;
    state.interrupted = retry.failed;
    state.stepCapped = retry.capHit;
  }
  state.errors = computeErrors(ctx, state);
  if (!state.touched && state.errors.length) {
    state.closeReason = "no-build";
  }
  await ctx.onState(state);
  return state;
}

/** Una ronda correctiva: sólo errores, sin texto para el usuario. */
export async function runCorrectivePass(
  ctx: BuildEngineCtx,
  state: BuildJobState,
  _round: number
): Promise<BuildJobState> {
  await ctx.onPhase("corrective", "running");
  const nodeList = state.nodes
    .map(
      (n) =>
        `- ${n.id}: ${JSON.stringify({ label: n.data?.label, config: n.data?.config })}`
    )
    .join("\n");
  const edgeList = state.edges
    .map((e) => `- ${e.source} -> ${e.target}`)
    .join("\n");
  const messages: ModelMessage[] = [
    ...state.past.map(
      (m) => ({ role: m.role, content: m.content }) as ModelMessage
    ),
    { role: "user", content: ctx.instruction },
    {
      role: "user",
      content: `[App check, not from the user] The canvas you built has these DETERMINISTIC VALIDATION ERRORS:\n${state.errors
        .map((e) => `- ${e}`)
        .join(
          "\n"
        )}\n\nCurrent nodes:\n${nodeList}\nCurrent edges:\n${edgeList}\n\nFix exactly these errors with tool calls (update_parameters / connect / add_node / remove_node). Do NOT rebuild from scratch; reuse existing node ids. Do not write a message to the user in this pass.`,
    },
  ];
  const r = await runPass(ctx, state, messages, {
    visible: false,
    tools: toolsFor(ctx, state) as unknown as ToolSet,
    maxSteps: 30,
  });
  state.usage.passes += 1;
  state.usage.modelCalls += r.calls;
  if (r.failed) {
    state.interrupted = true;
  }
  if (r.capHit) {
    state.stepCapped = true;
  }
  state.errors = computeErrors(ctx, state);
  await ctx.onState(state);
  return state;
}

/** Guía final: el mismo agente ve lo que la app verificó y le cuenta al usuario. */
export async function runGuidePass(
  ctx: BuildEngineCtx,
  state: BuildJobState
): Promise<BuildJobState> {
  await ctx.onPhase("guide", "running");
  const initialIds = new Set(state.initialIds);
  const fresh = state.nodes.filter((n) => !initialIds.has(n.id));
  const apps = [
    ...new Set(
      fresh
        .map((n) => {
          const c = n.data?.config ?? {};
          const actionType =
            typeof c.actionType === "string" ? c.actionType : "";
          const toolkit = typeof c.toolkit === "string" ? c.toolkit : "";
          return (
            toolkit ||
            (actionType.includes("/") ? actionType.split("/")[0] : "")
          );
        })
        .filter((a) => a && a !== "composio")
        .map((a) => canonicalApp(a as string))
    ),
  ];
  const statuses: Record<string, ConnStatus> = apps.length
    ? await connectionStatuses(ctx.userId, apps).catch(
        () => ({}) as Record<string, ConnStatus>
      )
    : {};
  const aiPrompts = fresh
    .map((n) => ({
      label: String(n.data?.label ?? "step"),
      p: String((n.data?.config?.aiPrompt as string | undefined) ?? ""),
    }))
    .filter((x) => x.p);
  const trigger =
    state.nodes
      .filter((n) => n.type === "trigger")
      .map(
        (n) =>
          `${String(n.data?.config?.actionType ?? "?")}${n.data?.config?.cron ? ` (${String(n.data.config.cron)})` : ""}`
      )
      .join(", ") || "none";
  const review =
    `[App report after your build, verified by the app, not from the user] Trigger on the canvas: ${trigger}. Steps now on the canvas: ${
      state.nodes.map((n) => String(n.data?.label ?? n.id)).join(" -> ") ||
      "none"
    }.` +
    (aiPrompts.length
      ? `\nAI prompts you wrote (ask the user to review them, show them):\n${aiPrompts.map((x) => `- ${x.label}: "${x.p.slice(0, 600)}"`).join("\n")}`
      : "") +
    `\nData flow facts (app-computed): ${lineageFacts(state as unknown as Shadow).join(" ")} Compare them with what the user asked for and say plainly any gap; never call it complete if they disagree.` +
    `\nApps still NOT connected: ${
      apps
        .filter((a) => statuses[a] !== "connected")
        .map((a) => `${a}: ${statuses[a] ?? "unknown"}`)
        .join(", ") || "none"
    }.` +
    (state.errors.length
      ? `\nUnresolved checks: ${state.errors.join(" | ").slice(0, 900)}. Say plainly, in the user's own terms, what will not work yet; never name fields, nodes or settings, and never tell the user to edit anything. Offer to try fixing it again right away; never claim it is complete.`
      : "") +
    (state.timedOut
      ? "\nThe build hit the time limit; say what is pending."
      : "") +
    (state.interrupted
      ? "\nA model call was interrupted by an error while building; the canvas may be incomplete. Say so plainly."
      : "") +
    (state.collapsed
      ? `\nAfter your build the app itself merged the steps that were repeating per item into one Loop ("${state.collapsed.into}"). Say it in one short sentence, in the user's own terms, without naming nodes or settings.`
      : "") +
    (state.collapseNote
      ? `\nApp note to pass on plainly: ${state.collapseNote}`
      : "") +
    `\nNow tell the user in your own words: what you built (one sentence), then what is pending, one thing at a time${state.draftMode ? "; DRAFT MODE: do not request connections" : ""}. Do not rebuild anything.`;
  const messages: ModelMessage[] = [
    ...state.past.map(
      (m) => ({ role: m.role, content: m.content }) as ModelMessage
    ),
    { role: "user", content: ctx.instruction },
    { role: "user", content: review },
  ];
  const tools = {
    request_connection: (toolsFor(ctx, state) as Record<string, unknown>)
      .request_connection,
    show_form: (toolsFor(ctx, state) as Record<string, unknown>).show_form,
  } as unknown as ToolSet;
  const r = await runPass(ctx, state, messages, {
    visible: true,
    tools,
    maxSteps: 4,
    maxTokens: 4096,
  });
  state.usage.passes += 1;
  state.usage.modelCalls += r.calls;
  if (r.failed) {
    state.interrupted = true;
  }
  if (r.capHit) {
    state.stepCapped = true;
  }
  await ctx.onState(state);
  return state;
}

export type { Operation } from "@/lib/agent/build-core";
