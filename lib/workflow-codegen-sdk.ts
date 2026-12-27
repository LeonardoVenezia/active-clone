import { splitConditionEdges } from "./condition-branches";
import { preValidateConditionExpression } from "./condition-validator";
import { explicitErrorPolicy } from "./node-error-policy";
import { generateErrorPolicyRunner } from "./workflow-error-policy-codegen";
import "server-only";

import { findActionById } from "@/plugins";
// System action codegen templates (not in plugin registry)
import conditionTemplate from "./codegen-templates/condition";
import databaseQueryTemplate from "./codegen-templates/database-query";
import formulaTemplate from "./codegen-templates/formula";
import httpRequestTemplate from "./codegen-templates/http-request";

// System actions that don't have plugins
const SYSTEM_CODEGEN_TEMPLATES: Record<string, string> = {
  "Database Query": databaseQueryTemplate,
  "HTTP Request": httpRequestTemplate,
  Condition: conditionTemplate,
  Fórmula: formulaTemplate,
};

import {
  ARRAY_INDEX_PATTERN,
  analyzeNodeUsage,
  buildEdgeMap,
  escapeForTemplateLiteral,
  findTriggerNodes,
  sanitizeFunctionName,
  sanitizeStepName,
  sanitizeVarName,
} from "./workflow-codegen-shared";
import type { WorkflowEdge, WorkflowNode } from "./workflow-store";

/**
 * Load step implementation from templates
 * Uses plugin registry for plugin actions, hardcoded templates for system actions
 */
const FUNCTION_BODY_REGEX =
  /export\s+(?:async\s+)?function\s+\w+\s*\([^)]*\)\s*(?::\s*[^{]+)?\s*\{([\s\S]*)\}/;

function loadStepImplementation(actionType: string): string | null {
  // Check system actions first
  let template = SYSTEM_CODEGEN_TEMPLATES[actionType];

  // Look up plugin action from registry if not a system action
  if (!template) {
    const action = findActionById(actionType);
    if (action?.codegenTemplate) {
      template = action.codegenTemplate;
    }
  }

  if (!template) {
    return null;
  }

  try {
    // Extract just the function body (remove export statement and function declaration)
    const functionMatch = template.match(FUNCTION_BODY_REGEX);

    if (functionMatch) {
      return functionMatch[1].trim();
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Process new format ID references (@nodeId:DisplayName)
 */
function processNewFormatID(trimmed: string, match: string): string {
  const withoutAt = trimmed.substring(1);
  const colonIndex = withoutAt.indexOf(":");

  if (colonIndex === -1) {
    return match; // Invalid format, keep original
  }

  const nodeId = withoutAt.substring(0, colonIndex);
  const rest = withoutAt.substring(colonIndex + 1);
  const dotIndex = rest.indexOf(".");
  const fieldPath = dotIndex !== -1 ? rest.substring(dotIndex + 1) : "";

  const sanitizedNodeId = nodeId.replace(/[^a-zA-Z0-9]/g, "_");

  if (!fieldPath) {
    return `\${outputs?.['${sanitizedNodeId}']?.data}`;
  }

  const accessPath = fieldPath
    .split(".")
    .map((part: string) => {
      const arrayMatch = part.match(ARRAY_INDEX_PATTERN);
      if (arrayMatch) {
        return `?.${arrayMatch[1]}?.[${arrayMatch[2]}]`;
      }
      return `?.${part}`;
    })
    .join("");

  return `\${outputs?.['${sanitizedNodeId}']?.data${accessPath}}`;
}

/**
 * Process legacy dollar references ($nodeId)
 */
function processLegacyDollarRef(trimmed: string): string {
  const withoutDollar = trimmed.substring(1);

  if (!(withoutDollar.includes(".") || withoutDollar.includes("["))) {
    const sanitizedNodeId = withoutDollar.replace(/[^a-zA-Z0-9]/g, "_");
    return `\${outputs?.['${sanitizedNodeId}']?.data}`;
  }

  const parts = withoutDollar.split(".");
  const nodeId = parts[0];
  const sanitizedNodeId = nodeId.replace(/[^a-zA-Z0-9]/g, "_");
  const fieldPath = parts.slice(1).join(".");

  if (!fieldPath) {
    return `\${outputs?.['${sanitizedNodeId}']?.data}`;
  }

  const accessPath = fieldPath
    .split(".")
    .map((part: string) => {
      const arrayMatch = part.match(ARRAY_INDEX_PATTERN);
      if (arrayMatch) {
        return `?.${arrayMatch[1]}?.[${arrayMatch[2]}]`;
      }
      return `?.${part}`;
    })
    .join("");

  return `\${outputs?.['${sanitizedNodeId}']?.data${accessPath}}`;
}

/**
 * Convert template variables to JavaScript expressions
 * Converts {{@nodeId:DisplayName.field}} to ${outputs?.['nodeId']?.data?.field}
 */
function convertTemplateToJS(template: string): string {
  if (!template || typeof template !== "string") {
    return template;
  }

  const pattern = /\{\{([^}]+)\}\}/g;

  return template.replace(pattern, (match, expression) => {
    const trimmed = expression.trim();

    if (trimmed.startsWith("@")) {
      return processNewFormatID(trimmed, match);
    }

    if (trimmed.startsWith("$")) {
      return processLegacyDollarRef(trimmed);
    }

    return match;
  });
}

// Helper to analyze which node outputs are used (extended from shared for SDK)
function analyzeNodeUsageSDK(nodes: WorkflowNode[]): Set<string> {
  const usedNodes = analyzeNodeUsage(nodes);

  // Always mark the last node as used (it's returned)
  const lastNode = nodes.at(-1);
  if (lastNode) {
    usedNodes.add(lastNode.id);
  }

  return usedNodes;
}

// Helper to create step name mapping
function createStepNameMapping(nodes: WorkflowNode[]): Map<string, string> {
  const stepNameCounts = new Map<string, number>();
  const nodeToStepName = new Map<string, string>();

  for (const node of nodes) {
    if (node.data.type === "action") {
      const config = node.data.config || {};
      const actionType = config.actionType as string;
      const baseLabel = node.data.label || actionType || "UnnamedStep";
      const baseName = sanitizeStepName(baseLabel);

      const count = stepNameCounts.get(baseName) || 0;
      stepNameCounts.set(baseName, count + 1);

      const uniqueName = count > 0 ? `${baseName}${count + 1}` : baseName;
      nodeToStepName.set(node.id, uniqueName);
    }
  }

  return nodeToStepName;
}

// Helper to generate all step functions
function generateAllStepFunctions(
  nodes: WorkflowNode[],
  nodeToStepName: Map<string, string>,
  generateStepFunc: (node: WorkflowNode, name?: string) => string
): string[] {
  const stepFunctions: string[] = [];

  for (const node of nodes) {
    if (node.data.type === "action") {
      const uniqueName = nodeToStepName.get(node.id);
      stepFunctions.push(generateStepFunc(node, uniqueName));
    }
  }

  return stepFunctions;
}

/**
 * Generate workflow SDK code from workflow definition
 * This generates proper "use workflow" and "use step" code
 */
export function generateWorkflowSDKCode(
  workflowName: string,
  nodes: WorkflowNode[],
  edges: WorkflowEdge[]
): string {
  const hasErrorPolicy = nodes.some((n) => explicitErrorPolicy(n.data.config));
  const imports = new Set<string>();
  const stepFunctions: string[] = [];

  // Build a map of node connections
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const edgesBySource = buildEdgeMap(edges);

  // Find trigger nodes
  const triggerNodes = findTriggerNodes(nodes, edges);

  // Analyze which node outputs are actually used
  const usedNodeOutputs = analyzeNodeUsageSDK(nodes);

  // Always import sleep and FatalError
  imports.add("import { sleep, FatalError } from 'workflow';");

  function buildEmailParams(config: Record<string, unknown>): string[] {
    imports.add("import { Resend } from 'resend';");
    return [
      `fromEmail: process.env.RESEND_FROM_EMAIL || 'noreply@example.com'`,
      `emailTo: \`${convertTemplateToJS((config.emailTo as string) || "user@example.com")}\``,
      `emailSubject: \`${convertTemplateToJS((config.emailSubject as string) || "Notification")}\``,
      `emailBody: \`${convertTemplateToJS((config.emailBody as string) || "No content")}\``,
      "apiKey: process.env.RESEND_API_KEY!",
    ];
  }

  function buildSlackParams(config: Record<string, unknown>): string[] {
    imports.add("import { WebClient } from '@slack/web-api';");
    return [
      `slackChannel: \`${convertTemplateToJS((config.slackChannel as string) || "#general")}\``,
      `slackMessage: \`${convertTemplateToJS((config.slackMessage as string) || "No message")}\``,
      "apiKey: process.env.SLACK_API_KEY!",
    ];
  }

  function buildTicketParams(config: Record<string, unknown>): string[] {
    imports.add("import { LinearClient } from '@linear/sdk';");
    const params = [
      `ticketTitle: \`${convertTemplateToJS((config.ticketTitle as string) || "New Issue")}\``,
      `ticketDescription: \`${convertTemplateToJS((config.ticketDescription as string) || "")}\``,
      "apiKey: process.env.LINEAR_API_KEY!",
    ];
    if (config.teamId) {
      params.push(`teamId: "${config.teamId}"`);
    }
    return params;
  }

  function buildAITextParams(config: Record<string, unknown>): string[] {
    imports.add("import { generateText } from 'ai';");
    const modelId = (config.aiModel as string) || "meta/llama-4-scout";

    // Determine the full model string with provider
    // If the model already contains a "/", it already has a provider prefix, so use as-is
    let modelString: string;
    if (modelId.includes("/")) {
      modelString = modelId;
    } else {
      // Infer provider from model name for models without provider prefix
      let provider: string;
      if (modelId.startsWith("gpt-") || modelId.startsWith("o1-")) {
        provider = "openai";
      } else if (modelId.startsWith("claude-")) {
        provider = "anthropic";
      } else {
        provider = "openai"; // default to openai
      }
      modelString = `${provider}/${modelId}`;
    }

    return [
      `model: "${modelString}"`,
      `prompt: \`${convertTemplateToJS((config.aiPrompt as string) || "")}\``,
      "apiKey: process.env.OPENAI_API_KEY!",
    ];
  }

  function buildAIImageParams(config: Record<string, unknown>): string[] {
    imports.add(
      "import { experimental_generateImage as generateImage } from 'ai';"
    );
    const imageModel =
      (config.imageModel as string) || "google/imagen-4.0-generate";
    return [
      `model: "${imageModel}"`,
      `prompt: \`${convertTemplateToJS((config.imagePrompt as string) || "")}\``,
      'size: "1024x1024"',
      "providerOptions: { openai: { apiKey: process.env.AI_GATEWAY_API_KEY! } }",
    ];
  }

  function buildDatabaseParams(config: Record<string, unknown>): string[] {
    return [
      `query: \`${convertTemplateToJS((config.dbQuery as string) || "SELECT 1")}\``,
    ];
  }

  function buildHttpParams(config: Record<string, unknown>): string[] {
    const params = [
      `url: "${config.endpoint || "https://api.example.com/endpoint"}"`,
      `method: "${config.httpMethod || "POST"}"`,
      `headers: ${config.httpHeaders || "{}"}`,
    ];
    if (config.httpBody) {
      params.push(`body: ${config.httpBody}`);
    }
    return params;
  }

  function buildConditionParams(config: Record<string, unknown>): string[] {
    return [
      `condition: ${convertTemplateToJS((config.condition as string) || "true")}`,
    ];
  }

  function buildFirecrawlParams(
    actionType: string,
    config: Record<string, unknown>
  ): string[] {
    imports.add("import FirecrawlApp from '@mendable/firecrawl-js';");

    const mode = actionType === "Search" ? "search" : "scrape";
    const formats = config.formats
      ? JSON.stringify(config.formats)
      : "['markdown']";

    const params = [
      `mode: '${mode}'`,
      "apiKey: process.env.FIRECRAWL_API_KEY!",
      `formats: ${formats}`,
    ];

    if (config.url) {
      params.push(
        `url: \`${convertTemplateToJS((config.url as string) || "")}\``
      );
    }
    if (config.query) {
      params.push(
        `query: \`${convertTemplateToJS((config.query as string) || "")}\``
      );
    }
    if (config.limit) {
      params.push(`limit: ${config.limit}`);
    }

    return params;
  }

  function buildV0CreateChatParams(config: Record<string, unknown>): string[] {
    imports.add("import { createClient } from 'v0-sdk';");
    const params = [
      `message: \`${convertTemplateToJS((config.message as string) || "")}\``,
      "apiKey: process.env.V0_API_KEY!",
    ];
    if (config.system) {
      params.push(
        `system: \`${convertTemplateToJS((config.system as string) || "")}\``
      );
    }
    return params;
  }

  function buildV0SendMessageParams(config: Record<string, unknown>): string[] {
    imports.add("import { createClient } from 'v0-sdk';");
    return [
      `chatId: \`${convertTemplateToJS((config.chatId as string) || "")}\``,
      `message: \`${convertTemplateToJS((config.message as string) || "")}\``,
      "apiKey: process.env.V0_API_KEY!",
    ];
  }

  function buildClerkGetUserParams(config: Record<string, unknown>): string[] {
    return [
      `userId: \`${convertTemplateToJS((config.userId as string) || "")}\``,
    ];
  }

  function buildClerkCreateUserParams(
    config: Record<string, unknown>
  ): string[] {
    const params = [
      `emailAddress: \`${convertTemplateToJS((config.emailAddress as string) || "")}\``,
    ];
    if (config.password) {
      params.push(
        `password: \`${convertTemplateToJS(config.password as string)}\``
      );
    }
    if (config.firstName) {
      params.push(
        `firstName: \`${convertTemplateToJS(config.firstName as string)}\``
      );
    }
    if (config.lastName) {
      params.push(
        `lastName: \`${convertTemplateToJS(config.lastName as string)}\``
      );
    }
    if (config.publicMetadata) {
      params.push(
        `publicMetadata: \`${convertTemplateToJS(config.publicMetadata as string)}\``
      );
    }
    if (config.privateMetadata) {
      params.push(
        `privateMetadata: \`${convertTemplateToJS(config.privateMetadata as string)}\``
      );
    }
    return params;
  }

  function buildClerkUpdateUserParams(
    config: Record<string, unknown>
  ): string[] {
    const params = [
      `userId: \`${convertTemplateToJS((config.userId as string) || "")}\``,
    ];
    if (config.firstName) {
      params.push(
        `firstName: \`${convertTemplateToJS(config.firstName as string)}\``
      );
    }
    if (config.lastName) {
      params.push(
        `lastName: \`${convertTemplateToJS(config.lastName as string)}\``
      );
    }
    if (config.publicMetadata) {
      params.push(
        `publicMetadata: \`${convertTemplateToJS(config.publicMetadata as string)}\``
      );
    }
    if (config.privateMetadata) {
      params.push(
        `privateMetadata: \`${convertTemplateToJS(config.privateMetadata as string)}\``
      );
    }
    return params;
  }

  function buildClerkDeleteUserParams(
    config: Record<string, unknown>
  ): string[] {
    return [
      `userId: \`${convertTemplateToJS((config.userId as string) || "")}\``,
    ];
  }

  function buildFormulaParams(config: Record<string, unknown>): string[] {
    const expression = (config.expression as string) || "";
    const rawInput = (config.input as string) || "";
    const params = [`expression: ${JSON.stringify(expression)}`];
    if (rawInput.trim().length > 0) {
      params.push(
        `input: \`${escapeForTemplateLiteral(convertTemplateToJS(rawInput))}\``
      );
    }
    return params;
  }

  function buildStepInputParams(
    actionType: string,
    config: Record<string, unknown>
  ): string[] {
    const paramBuilders: Record<string, () => string[]> = {
      "Send Email": () => buildEmailParams(config),
      "Send Slack Message": () => buildSlackParams(config),
      "Create Ticket": () => buildTicketParams(config),
      "Generate Text": () => buildAITextParams(config),
      "Generate Image": () => buildAIImageParams(config),
      "Database Query": () => buildDatabaseParams(config),
      "HTTP Request": () => buildHttpParams(config),
      Fórmula: () => buildFormulaParams(config),
      Condition: () => buildConditionParams(config),
      Scrape: () => buildFirecrawlParams(actionType, config),
      Search: () => buildFirecrawlParams(actionType, config),
      "Create Chat": () => buildV0CreateChatParams(config),
      "Send Message": () => buildV0SendMessageParams(config),
      // Clerk
      "Get User": () => buildClerkGetUserParams(config),
      "Create User": () => buildClerkCreateUserParams(config),
      "Update User": () => buildClerkUpdateUserParams(config),
      "Delete User": () => buildClerkDeleteUserParams(config),
    };

    const builder = paramBuilders[actionType];
    return builder ? builder() : [];
  }

  function generateStepFunction(
    node: WorkflowNode,
    uniqueStepName?: string
  ): string {
    const config = node.data.config || {};
    const actionType = config.actionType as string;
    const label = node.data.label || actionType || "UnnamedStep";
    const stepName = uniqueStepName || sanitizeStepName(label);

    const stepImplementation = loadStepImplementation(actionType);

    let stepBody: string;
    if (stepImplementation && node.data.type === "action") {
      const inputParams = buildStepInputParams(actionType, config);
      stepBody = hasErrorPolicy
        ? `  const outputs = input.outputs;
  const stepInput: Record<string, any> = {${inputParams.join(",\n")}, ...(input.config as Record<string, any>)};
${stepImplementation.replace(/\binput\b/g, "stepInput")}`
        : `  // Call step function with constructed input
  const stepInput = {
    ${inputParams.join(",\n    ")}
  };

      // Execute step implementation
      ${stepImplementation}`;
    } else {
      stepBody = "  return { success: true };";
    }

    return `async function ${stepName}(input: Record<string, unknown> & { outputs?: Record<string, { label: string; data: unknown }> }) {
  "use step";
  
${stepBody}
}`;
  }

  // Generate all step functions with unique names
  const nodeToStepName = createStepNameMapping(nodes);
  stepFunctions.push(
    ...generateAllStepFunctions(
      hasErrorPolicy
        ? nodes.filter(
            (n) =>
              !["Condition", "Delay", "Approval"].includes(
                String(n.data.config?.actionType)
              )
          )
        : nodes,
      nodeToStepName,
      generateStepFunction
    )
  );

  // Helper to generate trigger node code
  function generateTriggerCode(
    nodeId: string,
    label: string,
    indent: string
  ): string[] {
    // Skip trigger code if trigger outputs aren't used
    if (!usedNodeOutputs.has(nodeId)) {
      return [`${indent}// Trigger (outputs not used)`];
    }

    const varName = `result_${sanitizeVarName(nodeId)}`;
    return [
      `${indent}// Triggered`,
      `${indent}let ${varName} = input;`,
      `${indent}outputs['${sanitizeVarName(nodeId)}'] = { label: '${label}', data: ${varName} };`,
    ];
  }

  // Helper to generate action/transform node code
  function generateActionTransformCode(
    nodeId: string,
    nodeConfig: Record<string, unknown>,
    label: string,
    indent: string
  ): string[] {
    const nodeActionType = nodeConfig.actionType as string;
    const nodeLabel = label || nodeActionType || "UnnamedStep";
    const stepFnName =
      nodeToStepName.get(nodeId) || sanitizeStepName(nodeLabel);

    const lines: string[] = [`${indent}// ${nodeLabel}`];

    // Check if this node's output is used by any downstream node
    const outputIsUsed = usedNodeOutputs.has(nodeId);

    if (outputIsUsed) {
      const varName = `result_${sanitizeVarName(nodeId)}`;
      lines.push(
        `${indent}const ${varName} = await ${stepFnName}({ ...input, outputs });`
      );
      lines.push(
        `${indent}outputs['${sanitizeVarName(nodeId)}'] = { label: '${nodeLabel}', data: ${varName} };`
      );
    } else {
      // If output not used, don't store the result in a variable
      lines.push(`${indent}await ${stepFnName}({ ...input, outputs });`);
    }

    return lines;
  }

  // Helper to generate condition node code
  function generateConditionCode(
    nodeId: string,
    node: WorkflowNode,
    indent: string,
    visitedLocal: Set<string>
  ): string[] {
    const condition = (node.data.config?.condition as string) || "true";
    const convertedCondition = convertTemplateToJS(condition);
    // Misma regla que el motor (lib/condition-branches.ts).
    const { legacy, onTrue, onFalse } = splitConditionEdges(edges, nodeId);
    const conditionVarName = `conditionValue_${sanitizeVarName(nodeId)}`;
    const lines: string[] = [];

    const bodyLines = (ids: string[]) =>
      ids.flatMap((id) =>
        generateWorkflowBody(id, `${indent}  `, visitedLocal)
      );

    if (legacy) {
      if (onTrue.length > 0) {
        lines.push(`${indent}// ${node.data.label}`);
        lines.push(
          `${indent}const ${conditionVarName} = \`${escapeForTemplateLiteral(convertedCondition)}\`;`
        );
        lines.push(`${indent}if (${conditionVarName}) {`);
        lines.push(...bodyLines(onTrue));
        lines.push(`${indent}}`);
      }
    } else {
      lines.push(`${indent}// ${node.data.label}`);
      lines.push(
        `${indent}const ${conditionVarName} = \`${escapeForTemplateLiteral(convertedCondition)}\`;`
      );
      lines.push(`${indent}if (${conditionVarName}) {`);
      lines.push(...bodyLines(onTrue));
      lines.push(`${indent}} else {`);
      lines.push(...bodyLines(onFalse));
      lines.push(`${indent}}`);
    }

    return lines;
  }

  // Generate main workflow function
  function generateWorkflowBody(
    nodeId: string,
    indent = "  ",
    visitedLocal: Set<string> = new Set()
  ): string[] {
    if (visitedLocal.has(nodeId)) {
      return [];
    }

    visitedLocal.add(nodeId);
    const node = nodeMap.get(nodeId);
    if (!node) {
      return [];
    }

    const lines: string[] = [];

    switch (node.data.type) {
      case "trigger":
        lines.push(...generateTriggerCode(nodeId, node.data.label, indent));
        break;

      case "action": {
        const actionType = node.data.config?.actionType as string;
        // Handle condition as an action type
        if (actionType === "Condition") {
          lines.push(
            ...generateConditionCode(nodeId, node, indent, visitedLocal)
          );
          // Conditions handle their own next nodes
          return lines;
        }
        if (
          actionType === "Datos" ||
          actionType === "Frontend" ||
          actionType === "Comparar Stock" ||
          actionType === "Conciliar Pagos" ||
          actionType === "Revisar Envíos" ||
          actionType === "Alertas de Stock" ||
          actionType === "Preparar Avisos" ||
          actionType === "Preparar Respuestas"
        ) {
          lines.push(
            `${indent}// ${actionType} "${node.data.label}": NOT exported. It depends on the platform (data store / workflow page).`,
            `${indent}const result_${sanitizeVarName(nodeId)} = { status: "not-exported", actionType: "${actionType}" };`
          );
          break;
        }
        if (actionType === "Unir") {
          lines.push(
            `${indent}// Unir "${node.data.label}": NOT exported. The platform engine runs branches in parallel and waits here;`,
            `${indent}// this exported code runs steps one after another, so the join and its timeout are NOT reproduced.`,
            `${indent}const result_${sanitizeVarName(nodeId)} = { status: "not-exported", actionType: "Unir" };`
          );
          break;
        }
        lines.push(
          ...generateActionTransformCode(
            nodeId,
            node.data.config || {},
            node.data.label,
            indent
          )
        );
        break;
      }

      default:
        lines.push(`${indent}// Unknown node type: ${node.data.type}`);
        break;
    }

    // Process next nodes (conditions return early above)
    const nextNodes = edgesBySource.get(nodeId) || [];
    for (const nextNodeId of nextNodes) {
      lines.push(...generateWorkflowBody(nextNodeId, indent, visitedLocal));
    }

    return lines;
  }

  const workflowBody: string[] = [];

  if (hasErrorPolicy) {
    if (nodes.some((n) => n.data.config?.actionType === "Loop"))
      workflowBody.push(
        '  throw new Error("Export not supported: Loop execution is not available in this export. Run it on the platform.");'
      );
    workflowBody.push(
      "  const outputs: Record<string, {label:string;data:any}> = {};"
    );
    const callbacks: string[] = [];
    for (const node of nodes) {
      callbacks.push(`    ${JSON.stringify(node.id)}: async () => {`);
      const action = node.data.config?.actionType;
      if (node.data.type === "trigger") callbacks.push("      return input;");
      else if (action === "Condition") {
        const raw = node.data.config?.condition;
        const valid =
          typeof raw !== "string" || preValidateConditionExpression(raw).valid;
        // Convert template substitutions to expressions, not truthy strings.
        const expression =
          typeof raw === "string"
            ? convertTemplateToJS(raw).replace(/\$\{([^}]+)\}/g, "($1)")
            : String(Boolean(raw));
        callbacks.push(
          valid
            ? `      try { return {condition:Boolean(${expression || "false"})}; } catch { return {condition:false}; }`
            : "      return {condition:false};"
        );
      } else if (action === "Delay") {
        const secs = Math.round(
          Number(node.data.config?.durationMinutes || 0) * 60 +
            Number(node.data.config?.durationSeconds || 0)
        );
        callbacks.push(
          Number.isFinite(secs) && secs > 0 && secs <= 86_400
            ? `      await sleep(${secs}*1000); return {success:true,waitedSeconds:${secs}};`
            : '      return {success:false,error:"Invalid delay duration (1 second to 24 hours)."};'
        );
      } else if (action === "Approval") {
        imports.add("import { createHook } from 'workflow';");
        callbacks.push(
          `      const decision=await createHook<{approved?:boolean;note?:string}>({token:${JSON.stringify("approval:" + node.id)}});`,
          '      return decision?.approved===true ? {success:true,approved:true,note:decision.note} : {success:false,approved:false,error:"Aprobación rechazada."};'
        );
      } else if (action && loadStepImplementation(String(action)))
        callbacks.push(
          `      return await ${nodeToStepName.get(node.id)}({...input,outputs,config:__policyConfig(${JSON.stringify(node.data.config || {})})});`
        );
      else
        callbacks.push(
          `      return {success:false,error:${JSON.stringify("Unknown or unsupported action: " + action)}};`
        );
      callbacks.push("    },");
    }
    const runner = generateErrorPolicyRunner(nodes, edges, callbacks);
    workflowBody.push(
      ...runner.map((line) =>
        line.replace(
          "const __policyOutputs: Record<string, {label:string; data:any}> = {};",
          "const __policyOutputs = outputs;"
        )
      )
    );
  } else if (triggerNodes.length === 0) {
    workflowBody.push('  return { error: "No trigger nodes" };');
  } else {
    // Initialize outputs tracking
    workflowBody.push(
      "  // Track outputs from each node for template processing"
    );
    workflowBody.push(
      "  const outputs: Record<string, { label: string; data: unknown }> = {};"
    );
    workflowBody.push("");

    for (const trigger of triggerNodes) {
      workflowBody.push(...generateWorkflowBody(trigger.id));
    }

    // Find the last node to return its result
    const lastNode = nodes.at(-1);
    if (lastNode) {
      const lastVarName = `result_${sanitizeVarName(lastNode.id)}`;
      workflowBody.push("");
      workflowBody.push(`  return ${lastVarName};`);
    }
  }

  const functionName = sanitizeFunctionName(workflowName);

  const hasUnir = nodes.some(
    (n) => n.data.type === "action" && n.data.config?.actionType === "Unir"
  );
  const hasPlatformOnly = nodes.some(
    (n) =>
      n.data.type === "action" &&
      (n.data.config?.actionType === "Datos" ||
        n.data.config?.actionType === "Frontend" ||
        n.data.config?.actionType === "Comparar Stock" ||
        n.data.config?.actionType === "Conciliar Pagos" ||
        n.data.config?.actionType === "Revisar Envíos" ||
        n.data.config?.actionType === "Alertas de Stock" ||
        n.data.config?.actionType === "Preparar Avisos" ||
        n.data.config?.actionType === "Preparar Respuestas")
  );
  const PLATFORM_ONLY_GUARD = `\n  // EXPORT BLOCKED: this flow has a Datos or Frontend node. They depend on the platform (per-company data store and workflow page);\n  // this exported code cannot reproduce them, so it refuses to run instead of silently behaving differently.\n  const platformOnlyNotSupported: boolean = true;\n  if (platformOnlyNotSupported) {\n    throw new Error("Export not supported: this flow uses a Datos or Frontend node. Run it on the platform.");\n  }\n`;
  const UNIR_GUARD = `\n  // EXPORT BLOCKED: this flow has a Unir (join) node. The platform engine waits there for parallel branches (or a timeout);\n  // this exported code cannot reproduce that, so it refuses to run instead of silently behaving differently.\n  const unirNotSupported: boolean = true;\n  if (unirNotSupported) {\n    throw new Error("Export not supported: this flow uses a Unir node (join of parallel branches). Run it on the platform.");\n  }\n`;

  const mainFunction = `export async function ${functionName}(${hasErrorPolicy ? "input: Record<string, unknown> = {}" : ""}) {
  "use workflow";
${hasUnir ? UNIR_GUARD : ""}${hasPlatformOnly ? PLATFORM_ONLY_GUARD : ""}
  // Input from workflow trigger - replace with your trigger data
${hasErrorPolicy ? "" : "  const input: Record<string, unknown> = {};"}
  
${workflowBody.join("\n")}
}`;

  // Combine everything
  const code = `${Array.from(imports).join("\n")}

${stepFunctions.join("\n\n")}

${mainFunction}
`;

  return code;
}
