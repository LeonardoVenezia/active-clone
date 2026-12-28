import { companyVariablesDeniedForRun } from "@/lib/company/run-policy";
import { companyVariableKeys } from "@/lib/company-variables";

/**
 * Workflow-based executor using "use workflow" and "use step" directives
 * This executor captures step executions through the workflow SDK for better observability
 */

import { createHook, sleep } from "workflow";
import { conditionTargets } from "@/lib/condition-branches";
import {
  preValidateConditionExpression,
  validateConditionExpression,
} from "@/lib/condition-validator";
import { coleccionDeNodo } from "@/lib/recursos/resolver";
import { resolveFieldValue } from "./field-path";
import { createLoopBudget, MAX_LOOP_DEPTH } from "./loop-budget";
import { exposeStepOutput } from "./loop-output";
import {
  canContinueAfterError,
  explicitErrorPolicy,
  failedStepOutput,
} from "./node-error-policy";
import {
  integrationFromActionType,
  isOmittedOutput,
  isSourceInactive,
  omittedSourceOutput,
  SOLUTION_NODE_ACTION,
  type SolutionConfig,
  solutionConfigFromNodes,
} from "./soluciones/config";
import {
  getActionLabel,
  getStepImporter,
  type StepImporter,
} from "./step-registry";
import {
  recordApprovalDecisionStep,
  recordPendingApprovalStep,
} from "./steps/approval";
import { markExecutionStartErrorStep } from "./steps/execution-status";
import { joinStep } from "./steps/join";
import { recordRunOutcomeStep } from "./steps/run-outcome";
import { solutionOmittedStep } from "./steps/solution-omitted";
import type { StepContext } from "./steps/step-handler";
import { triggerStep } from "./steps/trigger";
import {
  diagnoseFormulaAction,
  diagnoseTemplateReferences,
} from "./template-diagnostics";
import { getErrorMessageAsync } from "./utils";
import type { WorkflowEdge, WorkflowNode } from "./workflow-store";

// System actions that don't have plugins - maps to module import functions
const SYSTEM_ACTIONS: Record<string, StepImporter> = {
  "Database Query": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/database-query") as Promise<any>,
    stepFunction: "databaseQueryStep",
  },
  "HTTP Request": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/http-request") as Promise<any>,
    stepFunction: "httpRequestStep",
  },
  Condition: {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/condition") as Promise<any>,
    stepFunction: "conditionStep",
  },
  Fórmula: {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/formula") as Promise<any>,
    stepFunction: "formulaStep",
  },
  Frontend: {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/frontend") as Promise<any>,
    stepFunction: "frontendStep",
  },
  Datos: {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/datos") as Promise<any>,
    stepFunction: "datosStep",
  },
  "Comparar Stock": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/stock-compare") as Promise<any>,
    stepFunction: "stockCompareStep",
  },
  "Conciliar Pagos": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/payment-reconcile") as Promise<any>,
    stepFunction: "paymentReconcileStep",
  },
  "Revisar Envíos": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/shipment-review") as Promise<any>,
    stepFunction: "shipmentReviewStep",
  },
  "Alertas de Stock": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/stock-alerts") as Promise<any>,
    stepFunction: "stockAlertsStep",
  },
  "Preparar Avisos": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/postpurchase-notices") as Promise<any>,
    stepFunction: "postpurchaseNoticesStep",
  },
  "Preparar Respuestas": {
    // biome-ignore lint/suspicious/noExplicitAny: Dynamic module import
    importer: () => import("./steps/support-assist") as Promise<any>,
    stepFunction: "supportAssistStep",
  },
};

type ExecutionResult = {
  success: boolean;
  data?: unknown;
  error?: string;
};

type NodeOutputs = Record<string, { label: string; data: unknown }>;

export type WorkflowExecutionInput = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  triggerInput?: Record<string, unknown>;
  executionId?: string;
  workflowId?: string; // Used by steps to fetch credentials
  userId?: string; // Workflow owner identity for the company-variable guard
  organizationId?: string; // Scoped organization for the company-variable guard
  dataOrganizationId?: string; // Server-resolved organization for the Datos action (never from node config)
  dataCanDefineFields?: boolean; // Server-decided: the runner is owner/admin of that organization (never from node config)
  /**
   * Reintento desde un paso: arranca en `fromNodeId` con las salidas que ya
   * habían quedado guardadas de los pasos anteriores. Los pasos previos no se
   * vuelven a ejecutar (no repiten efectos).
   */
  resume?: {
    fromNodeId: string;
    priorOutputs: Record<string, { label: string; data: unknown }>;
  };
  /** Versión publicada que corre esta ejecución (null = borrador). */
  workflowVersionId?: string;
  workflowVersion?: number;
};

/**
 * Helper to replace template variables in conditions
 */
// biome-ignore lint/nursery/useMaxParams: Helper function needs all parameters for template replacement
function replaceTemplateVariable(
  match: string,
  nodeId: string,
  rest: string,
  outputs: NodeOutputs,
  evalContext: Record<string, unknown>,
  varCounter: { value: number }
): string {
  const sanitizedNodeId = nodeId.replace(/[^a-zA-Z0-9]/g, "_");
  const output = outputs[sanitizedNodeId];

  if (!output) {
    console.log("[Condition] Output not found for node:", sanitizedNodeId);
    return match;
  }

  const dotIndex = rest.indexOf(".");
  let value: unknown;

  if (dotIndex === -1) {
    value = output.data;
  } else if (output.data === null || output.data === undefined) {
    value = undefined;
  } else {
    const fieldPath = rest.substring(dotIndex + 1);
    const resolved = resolveFieldValue(output.data, fieldPath);
    if (resolved === undefined) {
      console.log("[Condition] Field access failed:", fieldPath);
    }
    value = resolved;
  }

  const varName = `__v${varCounter.value}`;
  varCounter.value += 1;
  evalContext[varName] = value;
  return varName;
}

type ConditionEvalResult = {
  result: boolean;
  resolvedValues: Record<string, unknown>;
};

/**
 * Evaluate condition expression with template variable replacement
 * Uses Function constructor to evaluate user-defined conditions dynamically
 *
 * Security: Expressions are validated before evaluation to prevent code injection.
 * Only comparison operators, logical operators, and whitelisted methods are allowed.
 */
function evaluateConditionExpression(
  conditionExpression: unknown,
  outputs: NodeOutputs
): ConditionEvalResult {
  console.log("[Condition] Original expression:", conditionExpression);

  if (typeof conditionExpression === "boolean") {
    return { result: conditionExpression, resolvedValues: {} };
  }

  if (typeof conditionExpression === "string") {
    // Pre-validate the expression before any processing
    const preValidation = preValidateConditionExpression(conditionExpression);
    if (!preValidation.valid) {
      console.error("[Condition] Pre-validation failed:", preValidation.error);
      console.error("[Condition] Expression was:", conditionExpression);
      return { result: false, resolvedValues: {} };
    }

    try {
      const evalContext: Record<string, unknown> = {};
      const resolvedValues: Record<string, unknown> = {};
      let transformedExpression = conditionExpression;
      const templatePattern = /\{\{@([^:]+):([^}]+)\}\}/g;
      const varCounter = { value: 0 };

      transformedExpression = transformedExpression.replace(
        templatePattern,
        (match, nodeId, rest) => {
          const varName = replaceTemplateVariable(
            match,
            nodeId,
            rest,
            outputs,
            evalContext,
            varCounter
          );
          // Store the resolved value with a readable key (the display text from the template)
          resolvedValues[rest] = evalContext[varName];
          return varName;
        }
      );

      // Validate the transformed expression before evaluation
      const validation = validateConditionExpression(transformedExpression);
      if (!validation.valid) {
        console.error("[Condition] Validation failed:", validation.error);
        console.error("[Condition] Original expression:", conditionExpression);
        console.error(
          "[Condition] Transformed expression:",
          transformedExpression
        );
        return { result: false, resolvedValues };
      }

      const varNames = Object.keys(evalContext);
      const varValues = Object.values(evalContext);

      // Safe to evaluate - expression has been validated
      // Only contains: variables (__v0, __v1), operators, literals, and whitelisted methods
      const evalFunc = new Function(
        ...varNames,
        `return (${transformedExpression});`
      );
      const result = evalFunc(...varValues);
      return { result: Boolean(result), resolvedValues };
    } catch (error) {
      console.error("[Condition] Failed to evaluate condition:", error);
      console.error("[Condition] Expression was:", conditionExpression);
      return { result: false, resolvedValues: {} };
    }
  }

  return { result: Boolean(conditionExpression), resolvedValues: {} };
}

const SOURCE_PATTERN = /^\s*\{\{@([^:]+):([^}]+)\}\}\s*$/;

/**
 * Execute a single action step with logging via stepHandler
 * IMPORTANT: Steps receive only the integration ID as a reference to fetch credentials.
 * This prevents credentials from being logged in Vercel's workflow observability.
 */
async function executeActionStep(input: {
  actionType: string;
  config: Record<string, unknown>;
  outputs: NodeOutputs;
  context: StepContext;
  dataOrganizationId?: string;
  dataCanDefineFields?: boolean;
}) {
  const { actionType, outputs, context } = input;
  // Un nodo Datos puede referenciar su base por id (baseId). Se resuelve acá,
  // en el servidor y contra la empresa de la corrida, y el paso recibe la
  // colección como siempre. Sin baseId, el nombre guardado manda como antes.
  let config = input.config;
  if (actionType === "Datos" && typeof config?.baseId === "string") {
    const coleccion = await coleccionDeNodo(config, input.dataOrganizationId);
    if (coleccion) {
      config = { ...config, collection: coleccion };
    }
  }

  // Build step input WITHOUT credentials, but WITH integrationId reference and logging context
  const stepInput: Record<string, unknown> = {
    ...config,
    _context: context,
  };
  // Datos: the organization is injected by the server after the config spread,
  // so a node config can never choose it. Other actions never receive it.
  // biome-ignore lint/performance/noDelete: el tipo Record exige delete para retirar la key interna
  delete stepInput._dataOrganizationId;
  // biome-ignore lint/performance/noDelete: el tipo Record exige delete para retirar la key interna
  delete stepInput._dataCanDefineFields;
  if (
    actionType === "Datos" ||
    actionType === "Comparar Stock" ||
    actionType === "Conciliar Pagos" ||
    actionType === "Revisar Envíos" ||
    actionType === "Alertas de Stock" ||
    actionType === "Preparar Avisos" ||
    actionType === "Preparar Respuestas"
  ) {
    stepInput._dataOrganizationId = input.dataOrganizationId;
    stepInput._dataCanDefineFields = input.dataCanDefineFields === true;
  }

  // Special handling for Condition action - needs template evaluation
  if (actionType === "Condition") {
    const systemAction = SYSTEM_ACTIONS.Condition;
    const module = await systemAction.importer();
    const originalExpression = stepInput.condition;
    const { result: evaluatedCondition, resolvedValues } =
      evaluateConditionExpression(originalExpression, outputs);
    console.log("[Condition] Final result:", evaluatedCondition);

    return await module[systemAction.stepFunction]({
      condition: evaluatedCondition,
      // Include original expression and resolved values for logging purposes
      expression:
        typeof originalExpression === "string" ? originalExpression : undefined,
      values:
        Object.keys(resolvedValues).length > 0 ? resolvedValues : undefined,
      _context: context,
    });
  }

  // Special handling for Delay action - durable sleep in the workflow context
  if (actionType === "Delay") {
    const minutes = Number(config.durationMinutes ?? 0) || 0;
    const seconds = Number(config.durationSeconds ?? 0) || 0;
    const totalSeconds = Math.round(minutes * 60 + seconds);
    const MAX_DELAY_SECONDS = 24 * 60 * 60;
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
      return {
        success: false,
        error: "Delay needs a positive duration (minutes and/or seconds).",
      };
    }
    if (totalSeconds > MAX_DELAY_SECONDS) {
      return {
        success: false,
        error: "Delay exceeds the maximum of 24 hours.",
      };
    }
    console.log("[Delay] Sleeping", totalSeconds, "seconds");
    await sleep(totalSeconds * 1000);
    return { success: true, waitedSeconds: totalSeconds };
  }

  // Special handling for Approval action - durable human-in-the-loop pause.
  // The run suspends on a hook until someone approves or rejects it from the
  // runs UI (POST /api/workflows/executions/[executionId]/approve).
  if (actionType === "Approval") {
    const message =
      typeof config.message === "string" && config.message.trim()
        ? config.message.trim()
        : `Aprobación requerida: ${context.nodeName}`;
    const token = `approval:${context.executionId ?? "unknown"}:${context.nodeId}`;
    console.log("[Approval] Waiting for human decision", token);
    const hook = createHook<{ approved?: boolean; note?: string }>({
      token,
      metadata: {
        type: "approval",
        nodeId: context.nodeId,
        nodeName: context.nodeName,
        message,
      },
    });
    await recordPendingApprovalStep({
      executionId: context.executionId,
      nodeId: context.nodeId,
      nodeName: context.nodeName,
      message,
      hookToken: token,
    });
    const decision = await hook;
    const approved = decision?.approved === true;
    const note =
      typeof decision?.note === "string" && decision.note.trim()
        ? decision.note.trim()
        : undefined;
    console.log("[Approval] Decision received:", { approved, note });
    await recordApprovalDecisionStep({
      executionId: context.executionId,
      nodeId: context.nodeId,
      approved,
      note,
    });
    if (!approved) {
      return {
        success: false,
        approved: false,
        note,
        error: note ? `Aprobación rechazada: ${note}` : "Aprobación rechazada.",
      };
    }
    return { success: true, approved: true, note };
  }

  // Check system actions first (Database Query, HTTP Request)
  const systemAction = SYSTEM_ACTIONS[actionType];
  if (systemAction) {
    const module = await systemAction.importer();
    const stepFunction = module[systemAction.stepFunction];
    return await stepFunction(stepInput);
  }

  // Look up plugin action from the generated step registry
  const stepImporter = getStepImporter(actionType);
  if (stepImporter) {
    const module = await stepImporter.importer();
    const stepFunction = module[stepImporter.stepFunction];
    if (stepFunction) {
      return await stepFunction(stepInput);
    }

    return {
      success: false,
      error: `Step function "${stepImporter.stepFunction}" not found in module for action "${actionType}". Check that the plugin exports the correct function name.`,
    };
  }

  // Fallback for unknown action types
  return {
    success: false,
    error: `Unknown action type: "${actionType}". This action is not registered in the plugin system. Available system actions: ${Object.keys(SYSTEM_ACTIONS).join(", ")}.`,
  };
}

/**
 * Process template variables in config
 */
// Config keys that hold a JSON document as a string. When a {{@...}} template
// sits inside a JSON string literal there ("key": "{{@...}}"), substituted
// values must be JSON-escaped; otherwise quotes/newlines break the parse.
const JSON_STRING_CONFIG_KEYS = new Set([
  "arguments",
  "httpBody",
  "httpHeaders",
  "input",
  "operations",
  "responseSchema",
]);

function escapeForJsonString(raw: string): string {
  return (
    raw
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n")
      .replace(/\t/g, "\\t")
      // Remaining control characters (and the JS line separators) are not valid raw inside a JSON string.
      .replace(
        // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional escaping of control chars in JSON strings
        /[\u0000-\u001f\u2028\u2029]/g,
        (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`
      )
  );
}

function processTemplates(
  config: Record<string, unknown>,
  outputs: NodeOutputs
): Record<string, unknown> {
  const processed: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(config)) {
    if (typeof value === "string") {
      const jsonStringKey = JSON_STRING_CONFIG_KEYS.has(key);
      // Process template variables like {{@nodeId:Label.field}}
      let processedValue = value;
      const templatePattern = /\{\{@([^:]+):([^}]+)\}\}/g;
      processedValue = processedValue.replace(
        templatePattern,
        // biome-ignore lint/nursery/useMaxParams: firma fija del callback de String.replace
        (match, nodeId, rest, offset, whole) => {
          // Is the template inside a JSON string literal? Scan the original
          // (pre-replacement) value counting unescaped quotes up to offset.
          let inJsonString = false;
          if (jsonStringKey && typeof offset === "number") {
            const before = (whole as string).slice(0, offset);
            let inside = false;
            for (let i = 0; i < before.length; i++) {
              const ch = before[i];
              if (ch === "\\") {
                i += 1;
                continue;
              }
              if (ch === '"') {
                inside = !inside;
              }
            }
            inJsonString = inside;
          }
          const sanitizedNodeId = nodeId.replace(/[^a-zA-Z0-9]/g, "_");
          const output = outputs[sanitizedNodeId];
          if (!output) {
            return match;
          }

          const dotIndex = rest.indexOf(".");
          if (dotIndex === -1) {
            // No field path, return the entire output data
            const data = output.data;
            if (data === null || data === undefined) {
              // Return empty string for null/undefined data (e.g., from disabled nodes)
              return "";
            }
            if (typeof data === "object") {
              const json = JSON.stringify(data);
              return inJsonString ? escapeForJsonString(json) : json;
            }
            const str = String(data);
            return inJsonString ? escapeForJsonString(str) : str;
          }

          // If data is null/undefined, return empty string instead of trying to access fields
          if (output.data === null || output.data === undefined) {
            return "";
          }

          const fieldPath = rest.substring(dotIndex + 1);
          const current = resolveFieldValue(output.data, fieldPath);

          // Convert value to string, using JSON.stringify for objects/arrays
          if (current === null || current === undefined) {
            return "";
          }
          if (typeof current === "object") {
            const json = JSON.stringify(current);
            return inJsonString ? escapeForJsonString(json) : json;
          }
          const str = String(current);
          return inJsonString ? escapeForJsonString(str) : str;
        }
      );

      processed[key] = processedValue;
    } else {
      processed[key] = value;
    }
  }

  return processed;
}

/**
 * Main workflow executor function
 */
export async function executeWorkflow(input: WorkflowExecutionInput) {
  "use workflow";

  console.log("[Workflow Executor] Starting workflow execution");

  const { nodes, edges, triggerInput = {}, executionId, workflowId } = input;

  console.log("[Workflow Executor] Input:", {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    hasExecutionId: !!executionId,
    workflowId: workflowId || "none",
  });

  if (
    companyVariablesDeniedForRun({
      hasCompanyReferences: companyVariableKeys(nodes).length > 0,
      userId: input.userId,
      organizationId: input.organizationId,
      workflowId,
    })
  ) {
    // Closed by default: only the exact server-configured
    // owner/organization/workflow scope may run company references. Record
    // the refusal so it never stays an orphan pending row.
    await markExecutionStartErrorStep({
      executionId,
      error: "Company variable execution is not enabled",
    });
    throw new Error("Company variable execution is not enabled");
  }

  const outputs: NodeOutputs = {};
  const results: Record<string, ExecutionResult> = {};

  // Reintento desde un paso: lo que ya había salido bien queda como dato
  // disponible y como resultado exitoso, para que las referencias del flujo
  // sigan resolviendo y el cierre no marque la corrida como fallada por pasos
  // que esta corrida no ejecutó.
  const resume = input.resume;
  if (resume) {
    for (const [priorNodeId, prior] of Object.entries(resume.priorOutputs)) {
      outputs[priorNodeId.replace(/[^a-zA-Z0-9]/g, "_")] = {
        label: prior.label,
        data: prior.data,
      };
      results[priorNodeId] = { success: true, data: prior.data };
    }
    console.log("[Workflow Executor] Resuming from step:", resume.fromNodeId, {
      priorSteps: Object.keys(resume.priorOutputs).length,
    });
  }

  // Un Loop anidado multiplica ítems: la corrida lleva un tope global de
  // ejecuciones de paso, además del `maxItems` de cada Loop. Ver lib/loop-budget.ts.
  const loopBudget = createLoopBudget();

  // Solución cerrada configurable: la config por cliente se declara en un
  // nodo "Solución" del propio workflow (vive en workflows.nodes, sin
  // migraciones ni columnas nuevas). Fuentes explícitamente inactivas se
  // omiten REGISTRADAS; nunca se omite una fuente activa aunque falle.
  const solutionConfig: SolutionConfig | null = solutionConfigFromNodes(nodes);

  // Build node and edge maps
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edgesBySource = new Map<string, string[]>();
  for (const edge of edges) {
    const targets = edgesBySource.get(edge.source) || [];
    targets.push(edge.target);
    edgesBySource.set(edge.source, targets);
  }

  // Find trigger nodes
  const nodesWithIncoming = new Set(edges.map((e) => e.target));
  const triggerNodes = nodes.filter(
    (node) => node.data.type === "trigger" && !nodesWithIncoming.has(node.id)
  );

  console.log(
    "[Workflow Executor] Found",
    triggerNodes.length,
    "trigger nodes"
  );

  // Branch bookkeeping. A plain step with several parents still runs ONCE, when its first live parent reaches it (as before).
  // Only explicit "Unir" nodes wait for their parents (see arriveAtJoin). Parents are told whether they delivered (active) or
  // will never deliver (skipped by a false Condition, or failed) so a Unir never waits for a branch that cannot arrive.
  // Only parents reachable from a trigger count, and loop-back edges are ignored, so nothing waits forever.
  const reachable = new Set<string>();
  const backEdges = new Set<string>();
  {
    const state = new Map<string, 1 | 2>();
    const dfs = (id: string) => {
      state.set(id, 1);
      reachable.add(id);
      for (const t of edgesBySource.get(id) || []) {
        if (state.get(t) === 1) {
          backEdges.add(`${id}->${t}`);
        } else if (!state.has(t)) {
          dfs(t);
        }
      }
      state.set(id, 2);
    };
    for (const trigger of triggerNodes) {
      if (!state.has(trigger.id)) {
        dfs(trigger.id);
      }
    }
  }
  const waitingOn = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!(reachable.has(edge.source) && nodeMap.has(edge.target))) {
      continue;
    }
    if (backEdges.has(`${edge.source}->${edge.target}`)) {
      continue;
    }
    const set = waitingOn.get(edge.target) || new Set<string>();
    set.add(edge.source);
    waitingOn.set(edge.target, set);
  }
  const resolvedParents = new Map<string, Set<string>>();
  const propagated = new Set<string>();
  // Tell every child of `nodeId` whether this parent delivered (active) or will never deliver (inactive).
  async function resolveChildren(
    nodeId: string,
    active: boolean,
    visited: Set<string>
  ) {
    if (propagated.has(nodeId)) {
      return;
    }
    propagated.add(nodeId);
    const children = [...new Set(edgesBySource.get(nodeId) || [])];
    await Promise.all(
      children.map((child) => arrive(nodeId, child, active, visited))
    );
  }
  // Una Condition con dos salidas manda a cada hijo por su rama: los de la
  // rama que salió corren, los otros se enteran de que este padre no entrega.
  // Con aristas sin handle (idioma viejo) activeTargets son todos los hijos o
  // ninguno, así que el comportamiento es el de siempre.
  async function resolveBranchChildren(
    nodeId: string,
    activeTargets: string[],
    inactiveTargets: string[],
    visited: Set<string>
  ) {
    if (propagated.has(nodeId)) {
      return;
    }
    propagated.add(nodeId);
    const activeSet = new Set(activeTargets);
    const children = [...new Set([...activeTargets, ...inactiveTargets])];
    await Promise.all(
      children.map((child) =>
        arrive(nodeId, child, activeSet.has(child), visited)
      )
    );
  }
  const isJoinNode = (id: string) => {
    const n = nodeMap.get(id);
    return n?.data.type === "action" && n.data.config?.actionType === "Unir";
  };
  // Explicit "Unir" nodes: the only place where branches wait for each other.
  type JoinState = {
    status: Map<string, "ok" | "skipped" | "failed">;
    open: boolean;
    leader: boolean;
    timedOut: string[];
    release: () => void;
    gate: Promise<void>;
  };
  const joinStates = new Map<string, JoinState>();
  function joinStateFor(id: string): JoinState {
    let st = joinStates.get(id);
    if (!st) {
      let release: () => void = () => {};
      const gate = new Promise<void>((res) => {
        release = res;
      });
      st = {
        status: new Map(),
        open: true,
        leader: false,
        timedOut: [],
        release,
        gate,
      };
      joinStates.set(id, st);
    }
    return st;
  }
  function joinTimeoutMs(id: string): number | null {
    const cfg = nodeMap.get(id)?.data.config || {};
    if (cfg.joinMode !== "timeout") {
      return null;
    }
    const secs = Number(cfg.timeoutSeconds);
    if (!Number.isFinite(secs) || secs <= 0) {
      return null;
    }
    return Math.min(Math.round(secs), 24 * 60 * 60) * 1000;
  }
  async function arriveAtJoin(
    parentId: string,
    childId: string,
    active: boolean,
    visited: Set<string>
  ) {
    const st = joinStateFor(childId);
    if (!st.open || st.status.has(parentId)) {
      return; // late arrival after the deadline: ignored
    }
    let arrival: "failed" | "ok" | "skipped";
    if (results[parentId]?.success === false) {
      arrival = "failed";
    } else if (active) {
      arrival = "ok";
    } else {
      arrival = "skipped";
    }
    st.status.set(parentId, arrival);
    const needed = waitingOn.get(childId);
    if (!needed || st.status.size >= needed.size) {
      st.release();
    }
    if (st.leader) {
      return;
    }
    st.leader = true; // the first branch to arrive carries the wait; the others just report in and return
    const ms = joinTimeoutMs(childId);
    if (ms === null) {
      await st.gate;
    } else {
      await Promise.race([st.gate, sleep(ms)]);
    }
    st.open = false;
    st.timedOut = [...(needed || [])].filter((p) => !st.status.has(p));
    const anyOk = [...st.status.values()].includes("ok");
    if (
      anyOk ||
      st.timedOut.length > 0 ||
      [...st.status.values()].includes("failed")
    ) {
      await executeNode(childId, visited);
    } else {
      await resolveChildren(childId, false, visited);
    }
  }
  async function arrive(
    parentId: string,
    childId: string,
    active: boolean,
    visited: Set<string>
  ) {
    if (backEdges.has(`${parentId}->${childId}`)) {
      if (active) {
        await executeNode(childId, visited);
      }
      return;
    }
    if (isJoinNode(childId)) {
      return arriveAtJoin(parentId, childId, active, visited);
    }
    const done = resolvedParents.get(childId) || new Set<string>();
    resolvedParents.set(childId, done);
    if (done.has(parentId)) {
      return;
    }
    done.add(parentId);
    if (active) {
      await executeNode(childId, visited); // first live parent runs it, once (visited)
      return;
    }
    const needed = waitingOn.get(childId);
    if (needed && done.size < needed.size) {
      return;
    }
    if (!visited.has(childId)) {
      await resolveChildren(childId, false, visited);
    }
  }

  // Helper to get a meaningful node name
  function getNodeName(node: WorkflowNode): string {
    if (node.data.label) {
      return node.data.label;
    }
    if (node.data.type === "action") {
      const actionType = node.data.config?.actionType as string;
      if (actionType) {
        // Look up the human-readable label from the step registry
        const label = getActionLabel(actionType);
        if (label) {
          return label;
        }
      }
      return "Action";
    }
    if (node.data.type === "trigger") {
      return (node.data.config?.triggerType as string) || "Trigger";
    }
    return node.data.type;
  }

  /**
   * Execute a Loop node: resolves its source array from an earlier step's
   * output, then runs a linear chain of inner steps once per item.
   * Per-item templates: {{@item:Item.field}} and {{@index:Index.number}}.
   * Inner steps can reference earlier inner steps by their id.
   * Without an explicit policy, preserve legacy continue-per-item behavior.
   * An explicit policy controls inner failures and keeps the Loop failed.
   */
  async function executeLoopNode(
    node: WorkflowNode,
    config: Record<string, unknown>,
    baseOutputs: NodeOutputs,
    depth = 0
  ): Promise<ExecutionResult> {
    const label = node.data.label || node.id;
    if (depth >= MAX_LOOP_DEPTH) {
      return {
        success: false,
        error: `Loop "${label}": ${MAX_LOOP_DEPTH} niveles de Loop anidado es el máximo; este quedaría en el nivel ${depth + 1}.`,
      };
    }
    const source = typeof config.source === "string" ? config.source : "";
    let list: unknown;
    const sourceMatch = source.match(SOURCE_PATTERN);
    if (sourceMatch) {
      const sanitizedSourceId = sourceMatch[1].replace(/[^a-zA-Z0-9]/g, "_");
      const sourceOutput = baseOutputs[sanitizedSourceId];
      if (!sourceOutput) {
        return {
          success: false,
          error: `Loop "${label}": the step "${sourceMatch[1]}" that produces the list was not found or did not run.`,
        };
      }
      const dotIndex = sourceMatch[2].indexOf(".");
      list =
        dotIndex === -1
          ? sourceOutput.data
          : resolveFieldValue(
              sourceOutput.data,
              sourceMatch[2].substring(dotIndex + 1)
            );
    } else {
      try {
        list = JSON.parse(source);
      } catch {
        list = undefined;
      }
    }
    if (typeof list === "string") {
      try {
        list = JSON.parse(list);
      } catch {
        // keep as string; validation below rejects it
      }
    }
    // Unwrap a standard { success, data } step output when the source
    // references the whole step (no field path)
    if (
      list &&
      typeof list === "object" &&
      !Array.isArray(list) &&
      "success" in list &&
      "data" in list
    ) {
      list = (list as { data: unknown }).data;
    }
    if (!Array.isArray(list)) {
      return {
        success: false,
        error: `Loop "${label}": the source is not a list (got ${list === null || list === undefined ? String(list) : typeof list}). Point it to an array field, e.g. {{@search-orders:Search Orders.orders}}.`,
      };
    }
    const rawSteps = Array.isArray(config.steps) ? config.steps : [];
    if (rawSteps.length === 0) {
      return {
        success: false,
        error: `Loop "${label}": has no inner steps configured.`,
      };
    }
    const maxItems = Math.min(Math.max(Number(config.maxItems) || 50, 1), 50);
    const items = list.slice(0, maxItems);
    const loopResults: unknown[] = [];
    const loopItems: {
      index: number;
      item: unknown;
      steps: Record<string, unknown>;
      filtered?: boolean;
    }[] = [];
    const failed: { index: number; step?: string; error: string }[] = [];
    const filtered: { index: number }[] = [];

    const loopPolicy = explicitErrorPolicy(config);
    let stoppedOnRefusal = false;
    let cutByBudget = false;
    let processedItems = 0;
    for (let i = 0; i < items.length; i++) {
      processedItems += 1;
      const item = items[i];
      const itemOutputs: NodeOutputs = {
        ...baseOutputs,
        item: { label: "Item", data: item },
        index: { label: "Index", data: { number: i } },
      };
      // Un Loop puede nombrar su ítem (`as`) para que los Loops de adentro lo
      // sigan leyendo cuando `@item` pase a ser el ítem más interno.
      const itemAlias = typeof config.as === "string" ? config.as.trim() : "";
      if (itemAlias) {
        itemOutputs[itemAlias] = { label: itemAlias, data: item };
      }
      let itemResult: unknown = null;
      let itemFailed = false;
      let itemFiltered = false;
      const stepOutputs: Record<string, unknown> = {};
      for (let s = 0; s < rawSteps.length; s++) {
        const bodyStep = rawSteps[s] as {
          id?: string;
          actionType?: string;
          config?: Record<string, unknown>;
        } & Record<string, unknown>;
        const stepId = (bodyStep.id || `step-${s + 1}`).replace(
          /[^a-zA-Z0-9]/g,
          "_"
        );
        const stepAction = bodyStep.actionType;
        if (!stepAction) {
          failed.push({ index: i, error: "inner step has no actionType" });
          itemFailed = true;
          break;
        }
        // Accept parameters both nested under config and (as the AI
        // builder sometimes emits them) at the step's top level
        const {
          id: _bodyId,
          actionType: _bodyAction,
          steps: _bodySteps,
          config: bodyConfig,
          ...topLevelParams
        } = bodyStep;
        const rawBodyConfig = { ...topLevelParams, ...(bodyConfig || {}) };

        // Un Loop adentro de un Loop: misma recursión, y su `source` se resuelve
        // contra el ítem de este nivel (o contra un nombre de afuera, ver `as`).
        if (stepAction === "Loop") {
          if (!loopBudget.spend()) {
            cutByBudget = true;
            break;
          }
          const nestedConfig: Record<string, unknown> = {
            ...rawBodyConfig,
            // El modelo a veces escribe los pasos del Loop en el nivel del paso,
            // fuera de "config": el destructuring de arriba los saca a _bodySteps.
            steps:
              (bodyConfig as { steps?: unknown } | undefined)?.steps ??
              _bodySteps,
          };
          const nestedNode = {
            id: `${node.id}#${i + 1}.${stepId}`,
            type: "action",
            data: {
              label:
                (bodyStep as { label?: string }).label ||
                (bodyConfig?.label as string | undefined) ||
                "Loop",
              type: "action",
              config: nestedConfig,
            },
          } as unknown as WorkflowNode;
          const nested = await executeLoopNode(
            nestedNode,
            nestedConfig,
            itemOutputs,
            depth + 1
          );
          if (
            !nested.success &&
            (nested.data as { cutByBudget?: boolean } | undefined)?.cutByBudget
          ) {
            cutByBudget = true;
            break;
          }
          if (!nested.success) {
            const nestedError = nested.error || `Inner Loop "${stepId}" failed`;
            failed.push({ index: i, step: stepAction, error: nestedError });
            itemFailed = true;
            if (loopPolicy === "continue") {
              const errorOutput = failedStepOutput(nestedError);
              stepOutputs[stepId] = errorOutput;
              itemOutputs[stepId] = { label: stepAction, data: errorOutput };
              continue;
            }
            break;
          }
          itemResult = nested;
          stepOutputs[stepId] = exposeStepOutput(nested);
          itemOutputs[stepId] = { label: stepAction, data: nested };
          continue;
        }

        if (!loopBudget.spend()) {
          cutByBudget = true;
          break;
        }
        const processedBodyConfig = processTemplates(
          rawBodyConfig,
          itemOutputs
        );
        try {
          const bodyResult = await executeActionStep({
            actionType: stepAction,
            config: processedBodyConfig,
            outputs: itemOutputs,
            dataOrganizationId: input.dataOrganizationId,
            dataCanDefineFields: input.dataCanDefineFields,
            context: {
              executionId,
              nodeId: `${node.id}#${i + 1}.${stepId}`,
              nodeName: `${getNodeName(node)} item ${i + 1} - ${stepAction}`,
              nodeType: stepAction,
              warnings: [
                ...diagnoseTemplateReferences(rawBodyConfig, itemOutputs),
                ...diagnoseFormulaAction(rawBodyConfig),
              ],
            },
          });
          if (
            bodyResult &&
            typeof bodyResult === "object" &&
            "success" in bodyResult &&
            (bodyResult as { success: boolean }).success === false
          ) {
            const bodyError = (bodyResult as { error?: unknown }).error;
            failed.push({
              index: i,
              step: stepAction,
              error:
                typeof bodyError === "string"
                  ? bodyError
                  : (bodyError as { message?: string })?.message ||
                    `Inner step "${stepAction}" failed`,
            });
            itemFailed = true;
            const errorOutput = failedStepOutput(failed.at(-1)!.error);
            if (loopPolicy === "continue" && stepAction !== "Approval") {
              stepOutputs[stepId] = errorOutput;
              itemOutputs[stepId] = { label: stepAction, data: errorOutput };
              continue;
            }
            if (loopPolicy && stepAction === "Approval")
              stoppedOnRefusal = true;
            break;
          }
          itemResult = bodyResult;
          // items[].steps.<id>: wrapped results also expose their data fields flat (additive; .data stays). See lib/loop-output.ts
          stepOutputs[stepId] = exposeStepOutput(bodyResult);
          itemOutputs[stepId] = { label: stepAction, data: bodyResult };

          // Condition inside a Loop: a false result filters the item out —
          // skip the remaining inner steps for this item and continue with
          // the next one (not an error).
          if (
            stepAction === "Condition" &&
            bodyResult &&
            typeof bodyResult === "object" &&
            (bodyResult as { condition?: unknown }).condition === false
          ) {
            console.log(
              "[Workflow Executor] Loop item",
              i,
              "filtered out by inner Condition"
            );
            itemFiltered = true;
            break;
          }
        } catch (error) {
          failed.push({
            index: i,
            step: stepAction,
            error: await getErrorMessageAsync(error),
          });
          itemFailed = true;
          if (loopPolicy === "continue" && stepAction !== "Approval") {
            const errorOutput = failedStepOutput(failed.at(-1)!.error);
            stepOutputs[stepId] = errorOutput;
            itemOutputs[stepId] = { label: stepAction, data: errorOutput };
            continue;
          }
          if (loopPolicy && stepAction === "Approval") stoppedOnRefusal = true;
          break;
        }
      }
      if (cutByBudget) {
        break;
      }
      if (itemFiltered) {
        filtered.push({ index: i });
        loopItems.push({ index: i, item, steps: stepOutputs, filtered: true });
      } else if (!itemFailed) {
        loopResults.push(itemResult);
        loopItems.push({ index: i, item, steps: stepOutputs });
      } else if (loopPolicy) {
        loopItems.push({ index: i, item, steps: stepOutputs });
      }
      if ((loopPolicy === "stop" && itemFailed) || stoppedOnRefusal) break;
    }

    console.log("[Workflow Executor] Loop completed:", {
      nodeId: node.id,
      items: items.length,
      completed: loopResults.length,
      failed: failed.length,
    });

    if (cutByBudget) {
      console.log("[Workflow Executor] Loop cut by the per-run budget:", {
        nodeId: node.id,
        used: loopBudget.used,
        max: loopBudget.max,
      });
      return {
        success: false,
        error: loopBudget.message(label),
        data: {
          results: loopResults,
          items: loopItems,
          failed,
          filtered,
          count: items.length,
          completed: loopResults.length,
          failedCount: failed.length,
          filteredCount: filtered.length,
          truncated: list.length > maxItems,
          cutByBudget: true,
        },
      };
    }

    return {
      success: loopPolicy ? failed.length === 0 : true,
      ...(loopPolicy && failed.length ? { error: failed[0].error } : {}),
      data: {
        results: loopResults,
        items: loopItems,
        failed,
        filtered,
        count: items.length,
        ...(loopPolicy
          ? {
              processed: processedItems,
              stopped: processedItems < items.length,
              stoppedOnRefusal,
            }
          : {}),
        completed: loopResults.length,
        failedCount: failed.length,
        filteredCount: filtered.length,
        truncated: list.length > maxItems,
      },
    };
  }

  // Helper to execute a single node
  async function executeNode(nodeId: string, visited: Set<string> = new Set()) {
    if (visited.has(nodeId)) return; // Prevent cycles and double runs
    await runNode(nodeId, visited);
    const result = results[nodeId];
    const node = nodeMap.get(nodeId);
    if (result?.success === false && node) {
      result.error ||= "El paso falló.";
      // Keep the failed result and log. Continuing never makes a failed run green.
      outputs[nodeId.replace(/[^a-zA-Z0-9]/g, "_")] = {
        label: node.data.label || nodeId,
        data: {
          ...(result.data && typeof result.data === "object"
            ? result.data
            : {}),
          ...failedStepOutput(result.error || "El paso falló."),
        },
      };
      const refused = (
        result.data as { stoppedOnRefusal?: boolean } | undefined
      )?.stoppedOnRefusal;
      if (!refused && canContinueAfterError(node.data.config)) {
        await resolveChildren(nodeId, true, visited);
      }
    }
    // A step that ended without releasing its children (failed, no action type, unknown) counts as "will not deliver".
    await resolveChildren(nodeId, false, visited);
  }

  async function runNode(nodeId: string, visited: Set<string>) {
    console.log("[Workflow Executor] Executing node:", nodeId);

    if (visited.has(nodeId)) {
      console.log("[Workflow Executor] Node already visited, skipping");
      return; // Prevent cycles
    }
    visited.add(nodeId);

    const node = nodeMap.get(nodeId);
    if (!node) {
      console.log("[Workflow Executor] Node not found:", nodeId);
      return;
    }

    // Skip disabled nodes
    if (node.data.enabled === false) {
      console.log("[Workflow Executor] Skipping disabled node:", nodeId);

      // Store null output for disabled nodes so downstream templates don't fail
      const sanitizedNodeId = nodeId.replace(/[^a-zA-Z0-9]/g, "_");
      outputs[sanitizedNodeId] = {
        label: node.data.label || nodeId,
        data: null,
      };

      await resolveChildren(nodeId, true, visited);
      return;
    }

    try {
      let result: ExecutionResult;

      if (node.data.type === "trigger") {
        console.log("[Workflow Executor] Executing trigger node");

        const config = node.data.config || {};
        const triggerType = config.triggerType as string;

        // Solución: un disparador de integración cuya fuente está
        // explícitamente inactiva se omite REGISTRADO (sin consulta, sin
        // espera, sin error). Se entrega como rama inactiva: lo que cuelga
        // de él se salta sin fallar.
        const triggerIntegration =
          triggerType === "Integration" &&
          typeof config.integrationTrigger === "string"
            ? integrationFromActionType(config.integrationTrigger)
            : integrationFromActionType(triggerType || "");
        if (
          triggerIntegration &&
          isSourceInactive(solutionConfig, triggerIntegration)
        ) {
          console.log(
            "[Workflow Executor] Trigger omitted by solution config:",
            triggerIntegration
          );
          const omittedTrigger = await solutionOmittedStep({
            result: {
              success: true,
              data: omittedSourceOutput(triggerIntegration),
            },
            _context: {
              executionId,
              workflowId,
              nodeId: node.id,
              nodeName: `${getNodeName(node)} (omitido por solución)`,
              nodeType: `trigger:${triggerType || "unknown"}`,
            },
          });
          results[nodeId] = omittedTrigger;
          outputs[nodeId.replace(/[^a-zA-Z0-9]/g, "_")] = {
            label: node.data.label || nodeId,
            data: null,
          };
          await resolveChildren(nodeId, false, visited);
          return;
        }

        let triggerData: Record<string, unknown> = {
          triggered: true,
          timestamp: Date.now(),
        };

        // Handle webhook mock request for test runs
        if (
          triggerType === "Webhook" &&
          config.webhookMockRequest &&
          (!triggerInput || Object.keys(triggerInput).length === 0)
        ) {
          try {
            const mockData = JSON.parse(config.webhookMockRequest as string);
            triggerData = { ...triggerData, ...mockData };
            console.log(
              "[Workflow Executor] Using webhook mock request data:",
              mockData
            );
          } catch (error) {
            console.error(
              "[Workflow Executor] Failed to parse webhook mock request:",
              error
            );
          }
        } else if (triggerInput && Object.keys(triggerInput).length > 0) {
          // Use provided trigger input
          triggerData = { ...triggerData, ...triggerInput };
        }

        // Build context for logging
        const triggerContext: StepContext = {
          executionId,
          nodeId: node.id,
          nodeName: getNodeName(node),
          nodeType: node.data.type,
        };

        // Execute trigger step (handles logging internally)
        const triggerResult = await triggerStep({
          triggerData,
          _context: triggerContext,
        });

        result = {
          success: triggerResult.success,
          data: triggerResult.data,
        };
      } else if (node.data.type === "action") {
        const config = node.data.config || {};
        const actionType = config.actionType as string | undefined;

        console.log("[Workflow Executor] Executing action node:", actionType);

        // Check if action type is defined
        if (!actionType) {
          result = {
            success: false,
            error: `Action node "${node.data.label || node.id}" has no action type configured`,
          };
          results[nodeId] = result;
          return;
        }

        // El nodo "Solución" sólo DECLARA configuración: no llama
        // proveedores ni transforma datos. Pasa como no-op exitoso.
        if (actionType === SOLUTION_NODE_ACTION) {
          result = {
            success: true,
            data: { solucion: solutionConfig?.name ?? true },
          };
          results[nodeId] = result;
          outputs[nodeId.replace(/[^a-zA-Z0-9]/g, "_")] = {
            label: node.data.label || nodeId,
            data: result.data,
          };
          await resolveChildren(nodeId, true, visited);
          return;
        }

        // Solución: un paso de una fuente explícitamente inactiva se omite
        // REGISTRADO (sin consulta, sin espera, sin error). La omisión se
        // entrega como rama inactiva: Unir la lista aparte y los
        // consumidores en cadena se saltan sin fallar. Las acciones de
        // sistema (sin "/") nunca se omiten. Una fuente ACTIVA sin
        // credencial sigue fallando visible dentro del paso: jamás se
        // confunde con una omisión.
        const stepIntegration = integrationFromActionType(actionType);
        if (
          stepIntegration &&
          isSourceInactive(solutionConfig, stepIntegration)
        ) {
          console.log(
            "[Workflow Executor] Step omitted by solution config:",
            stepIntegration
          );
          const omitted = await solutionOmittedStep({
            result: {
              success: true,
              data: omittedSourceOutput(stepIntegration),
            },
            _context: {
              executionId,
              workflowId,
              nodeId: node.id,
              nodeName: `${getNodeName(node)} (omitido por solución)`,
              nodeType: actionType,
            },
          });
          results[nodeId] = omitted;
          outputs[nodeId.replace(/[^a-zA-Z0-9]/g, "_")] = {
            label: node.data.label || nodeId,
            data: null,
          };
          await resolveChildren(nodeId, false, visited);
          return;
        }

        // Loop nodes resolve their own source and run inner steps per item
        if (actionType === "Loop") {
          result = await executeLoopNode(node, config, outputs);
          results[nodeId] = result;
          const sanitizedLoopNodeId = nodeId.replace(/[^a-zA-Z0-9]/g, "_");
          outputs[sanitizedLoopNodeId] = {
            label: node.data.label || nodeId,
            data: result.data,
          };
          if (result.success) {
            await resolveChildren(nodeId, true, visited);
          }
          return;
        }

        // Unir: build the unified output from what each parent delivered; never calls a provider.
        if (actionType === "Unir") {
          const st = joinStateFor(nodeId);
          const label = (id: string) => nodeMap.get(id)?.data.label || id;
          const key = (id: string) => id.replace(/[^a-zA-Z0-9]/g, "_");
          const inputs: Record<string, unknown> = {};
          const completed: string[] = [];
          const failed: string[] = [];
          const skipped: string[] = [];
          // Ramas omitidas por configuración de solución: se listan aparte
          // de las salteadas por condición; nunca son fallo ni datos.
          const omitted: string[] = [];
          for (const [pid, status] of st.status) {
            if (status === "ok") {
              completed.push(label(pid));
              inputs[key(pid)] = outputs[key(pid)]?.data ?? null;
            } else if (status === "failed") failed.push(label(pid));
            else if (isOmittedOutput(results[pid]?.data))
              omitted.push(label(pid));
            else skipped.push(label(pid));
          }
          const timedOut = st.timedOut.map(label);
          const data = {
            inputs,
            completed,
            failed,
            skipped,
            omitted,
            timedOut,
            hasTimedOut: timedOut.length > 0,
          };
          const cfg2 = config as Record<string, unknown>;
          let error: string | undefined;
          if (
            failed.length > 0 &&
            (Boolean(explicitErrorPolicy(cfg2)) ||
              cfg2.onParentFailure !== "continue")
          ) {
            error = `Unir: fallaron ramas de entrada: ${failed.join(", ")}.`;
          } else if (
            timedOut.length > 0 &&
            (Boolean(explicitErrorPolicy(cfg2)) ||
              cfg2.onTimeout !== "continue")
          ) {
            error = `Unir: se agotó el tiempo de espera; faltaron: ${timedOut.join(", ")}.`;
          } else if (completed.length === 0) {
            error = "Unir: ninguna rama de entrada terminó con datos.";
          }
          result = await joinStep({
            result: error
              ? { success: false, error, data }
              : { success: true, data },
            _context: {
              executionId,
              workflowId,
              nodeId: node.id,
              nodeName: node.data.label || "Unir",
              nodeType: actionType,
            },
          });
          results[nodeId] = result;
          outputs[nodeId.replace(/[^a-zA-Z0-9]/g, "_")] = {
            label: node.data.label || nodeId,
            data,
          };
          if (result.success) await resolveChildren(nodeId, true, visited);
          return;
        }

        // Process templates in config, but keep condition unprocessed for special handling
        const configWithoutCondition = { ...config };
        const originalCondition = config.condition;
        configWithoutCondition.condition = undefined;

        const processedConfig = processTemplates(
          configWithoutCondition,
          outputs
        );

        // Add back the original condition (unprocessed)
        if (originalCondition !== undefined) {
          processedConfig.condition = originalCondition;
        }

        // Build step context for logging (stepHandler will handle the logging)
        const stepContext: StepContext = {
          executionId,
          workflowId,
          nodeId: node.id,
          nodeName: getNodeName(node),
          nodeType: actionType,
          warnings: [
            ...diagnoseTemplateReferences(config, outputs),
            ...diagnoseFormulaAction(config),
          ],
        };

        // Execute the action step with stepHandler (logging is handled inside)
        // IMPORTANT: We pass integrationId via config, not actual credentials
        // Steps fetch credentials internally using fetchCredentials(integrationId)
        console.log("[Workflow Executor] Calling executeActionStep");
        const stepResult = await executeActionStep({
          actionType,
          config: processedConfig,
          outputs,
          context: stepContext,
          dataOrganizationId: input.dataOrganizationId,
          dataCanDefineFields: input.dataCanDefineFields,
        });

        console.log("[Workflow Executor] Step result received:", {
          hasResult: !!stepResult,
          resultType: typeof stepResult,
        });

        // Check if the step returned an error result
        const isErrorResult =
          stepResult &&
          typeof stepResult === "object" &&
          "success" in stepResult &&
          (stepResult as { success: boolean }).success === false;

        if (isErrorResult) {
          const errorResult = stepResult as {
            success: false;
            error?: string | { message: string };
          };
          // Support both old format (error: string) and new format (error: { message: string })
          const errorMessage =
            typeof errorResult.error === "string"
              ? errorResult.error
              : errorResult.error?.message ||
                `Step "${actionType}" in node "${node.data.label || node.id}" failed without a specific error message.`;
          result = {
            success: false,
            error: errorMessage,
            data: stepResult,
          };
        } else {
          result = {
            success: true,
            data: stepResult,
          };
        }
      } else {
        console.log("[Workflow Executor] Unknown node type:", node.data.type);
        result = {
          success: false,
          error: `Unknown node type "${node.data.type}" in node "${node.data.label || node.id}". Expected "trigger" or "action".`,
        };
      }

      // Store results
      results[nodeId] = result;

      // Store outputs with sanitized nodeId for template variable lookup
      const sanitizedNodeId = nodeId.replace(/[^a-zA-Z0-9]/g, "_");
      outputs[sanitizedNodeId] = {
        label: node.data.label || nodeId,
        data: result.data,
      };

      console.log("[Workflow Executor] Node execution completed:", {
        nodeId,
        success: result.success,
      });

      // Execute next nodes
      if (result.success) {
        // Check if this is a condition node
        const isConditionNode =
          node.data.type === "action" &&
          node.data.config?.actionType === "Condition";

        if (isConditionNode) {
          const conditionResult = (result.data as { condition?: boolean })
            ?.condition;
          console.log(
            "[Workflow Executor] Condition node result:",
            conditionResult
          );
          // Dos idiomas: aristas sin handle = el viejo (corren todos los hijos
          // si es verdadera, ninguno si es falsa); aristas que salen por
          // "true"/"false" = corre sólo la rama que coincide.
          const branches = conditionTargets(
            edges,
            nodeId,
            conditionResult === true
          );
          console.log("[Workflow Executor] Condition branches:", {
            idioma: branches.legacy ? "viejo" : "dos salidas",
            run: branches.active.length,
            skip: branches.inactive.length,
          });
          await resolveBranchChildren(
            nodeId,
            branches.active,
            branches.inactive,
            visited
          );
          if (branches.inactive.length > 0) {
            const seen = new Set<string>();
            const walk = (id: string) => {
              for (const t of edgesBySource.get(id) || []) {
                if (!seen.has(t)) {
                  seen.add(t);
                  walk(t);
                }
              }
            };
            for (const seed of branches.inactive) {
              walk(seed);
            }
            // Merge semantics: nodes with another active parent still run
            // (any-parent, once). Record candidates now; count as actually
            // skipped only the ones that never executed (checked at the end).
            skipCandidates.push({ label: getNodeName(node), nodes: seen });
          }
        } else {
          // For non-condition nodes, execute all next nodes in parallel
          const nextNodes = edgesBySource.get(nodeId) || [];
          console.log(
            "[Workflow Executor] Executing",
            nextNodes.length,
            "next nodes in parallel"
          );
          // Execute all next nodes in parallel
          await resolveChildren(nodeId, true, visited);
        }
      }
    } catch (error) {
      console.error("[Workflow Executor] Error executing node:", nodeId, error);
      const errorMessage = await getErrorMessageAsync(error);
      const errorResult = {
        success: false,
        error: errorMessage,
      };
      results[nodeId] = errorResult;
      // Note: stepHandler already logged the error for action steps
      // Trigger steps don't throw, so this catch is mainly for unexpected errors
    }
  }

  const skipCandidates: { label: string; nodes: Set<string> }[] = [];
  // Execute from each trigger node in parallel
  const workflowStartTime = Date.now();
  try {
    console.log("[Workflow Executor] Starting execution from trigger nodes");

    if (resume) {
      await executeNode(resume.fromNodeId);
    } else {
      await Promise.all(triggerNodes.map((trigger) => executeNode(trigger.id)));
    }

    const finalSuccess = Object.values(results).every((r) => r.success);
    const duration = Date.now() - workflowStartTime;
    const skipReasons: string[] = [];
    for (const { label, nodes: candidates } of skipCandidates) {
      const notRun = [...candidates].filter((id) => !results[id]);
      if (notRun.length > 0) {
        skipReasons.push(
          `Filtro no cumplido en "${label}": ${notRun.length} paso(s) no se ejecutaron`
        );
      }
    }

    console.log("[Workflow Executor] Workflow execution completed:", {
      success: finalSuccess,
      resultCount: Object.keys(results).length,
      duration,
    });

    // Update execution record if we have an executionId
    if (executionId) {
      try {
        await recordRunOutcomeStep({
          executionId,
          status: finalSuccess ? "success" : "error",
          output: skipReasons.length
            ? {
                skipped: true,
                message: skipReasons.join(". "),
                lastExecuted: Object.values(results).at(-1)?.data,
              }
            : Object.values(results).at(-1)?.data,
          error: Object.values(results).find((r) => !r.success)?.error,
          startTime: workflowStartTime,
          ...(resume ? { resumedFromNodeId: resume.fromNodeId } : {}),
          ...(input.workflowVersionId
            ? { workflowVersionId: input.workflowVersionId }
            : {}),
          ...(input.workflowVersion === undefined
            ? {}
            : { workflowVersion: input.workflowVersion }),
        });
        console.log("[Workflow Executor] Updated execution record");
      } catch (error) {
        console.error(
          "[Workflow Executor] Failed to update execution record:",
          error
        );
      }
    }

    return {
      success: finalSuccess,
      results,
      outputs,
    };
  } catch (error) {
    console.error(
      "[Workflow Executor] Fatal error during workflow execution:",
      error
    );

    const errorMessage = await getErrorMessageAsync(error);

    // Update execution record with error if we have an executionId
    if (executionId) {
      try {
        await recordRunOutcomeStep({
          executionId,
          status: "error",
          error: errorMessage,
          startTime: workflowStartTime,
          ...(resume ? { resumedFromNodeId: resume.fromNodeId } : {}),
          ...(input.workflowVersionId
            ? { workflowVersionId: input.workflowVersionId }
            : {}),
          ...(input.workflowVersion === undefined
            ? {}
            : { workflowVersion: input.workflowVersion }),
        });
      } catch (logError) {
        console.error("[Workflow Executor] Failed to log error:", logError);
      }
    }

    return {
      success: false,
      results,
      outputs,
      error: errorMessage,
    };
  }
}
