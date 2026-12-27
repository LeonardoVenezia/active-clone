import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { canRunWithCompanyVariables } from "@/lib/company/run-policy";
import { companyVariableKeys } from "@/lib/company-variables";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { orgForWorkflowRead } from "@/lib/datos/access";
import { datosEnabled } from "@/lib/datos/core";
import { canDefineDatosFields } from "@/lib/datos/frontend";
import { db } from "@/lib/db";
import {
  workflowExecutionLogs,
  workflowExecutions,
  workflowShares,
  workflows,
} from "@/lib/db/schema";
import {
  buildResumePlan,
  nodosAlcanzablesDesde,
  type ResumePlan,
} from "@/lib/reliability/resume-plan";
import { accionConEfecto } from "@/lib/reliability/side-effects";
import type { WorkflowEdge, WorkflowNode } from "@/lib/workflow-store";
import { publishedSnapshot } from "@/lib/workflows/published";
import { needsDatosContext, startWorkflowRun } from "@/lib/workflows/start-run";

/**
 * Reintentar una corrida desde el paso que falló, sin volver a ejecutar los
 * pasos anteriores.
 *
 * Se crea una corrida nueva (la original no se toca), con las salidas
 * guardadas de los pasos que ya habían terminado bien. Las mismas
 * autorizaciones que el botón Ejecutar: dueño del flujo o alguien con acceso
 * compartido.
 */
/**
 * El paso desde el que se reanuda tiene que existir y no puede ser un Unir:
 * Unir arma su salida con lo que entregó cada rama, y en un reintento esas
 * ramas no corren, así que siempre fallaría.
 */
function validarPasoDeReanudacion(
  nodes: WorkflowNode[],
  fromNodeId: string
): { error: NextResponse } | { ok: true } {
  const targetNode = nodes.find((node) => node.id === fromNodeId);
  if (targetNode?.data?.config?.actionType === "Unir") {
    return {
      error: NextResponse.json(
        {
          error:
            "El paso que falló es un Unir: junta lo que entregan sus ramas y esas ramas no corren en un reintento. Ejecutá el flujo completo.",
        },
        { status: 409 }
      ),
    };
  }
  if (!targetNode) {
    return {
      error: NextResponse.json(
        {
          error:
            "Ese paso ya no existe en el flujo: el flujo cambió desde esta corrida. Ejecutalo completo.",
        },
        { status: 409 }
      ),
    };
  }
  // Un paso que cobra, factura o manda algo puede haber llegado antes de que
  // se cortara la respuesta: reintentarlo desde ahí lo duplica.
  const actionType = targetNode?.data?.config?.actionType as string | undefined;
  if (
    accionConEfecto(
      actionType,
      targetNode?.data?.config as Record<string, unknown> | undefined
    )
  ) {
    return {
      error: NextResponse.json(
        {
          error:
            "El paso que falló cobra, factura o manda algo: si el intento anterior llegó, reintentarlo lo duplica. Revisá en el servicio si el primero llegó. Si no llegó, ejecutá el flujo completo.",
        },
        { status: 409 }
      ),
    };
  }
  return { ok: true };
}

/** Estados que significan "este paso ya se intentó" en la corrida original. */
const YA_INTENTADO = new Set([
  "success",
  "error",
  "running",
  "waiting_approval",
]);

type PasoDelLoop = {
  id?: string;
  actionType?: string;
  label?: string;
  config?: Record<string, unknown>;
  steps?: PasoDelLoop[];
};

/** ¿Algún paso de adentro de un Loop (o de un Loop anidado) tiene efecto? */
function loopConEfecto(pasos: PasoDelLoop[]): boolean {
  return pasos.some(
    (paso) =>
      accionConEfecto(paso.actionType, paso.config) ||
      (paso.actionType === "Loop" && loopConEfecto(paso.steps ?? []))
  );
}

/**
 * ¿Este paso (o el Loop que lo contiene) tiene efecto y ya se intentó?
 * Devuelve el nombre para mostrar, o null si no aplica.
 */
function efectoYaIntentadoDeNodo(
  node: WorkflowNode,
  intentados: { nodeId: string; status: string }[]
): string | null {
  const config = node.data?.config as Record<string, unknown> | undefined;
  const actionType = config?.actionType as string | undefined;
  const conEfecto =
    accionConEfecto(actionType, config) ||
    (actionType === "Loop" &&
      loopConEfecto((config?.steps as PasoDelLoop[] | undefined) ?? []));
  if (!conEfecto) {
    return null;
  }
  const corrida = intentados.find(
    (log) => log.nodeId === node.id || log.nodeId.startsWith(`${node.id}#`)
  );
  return corrida ? String(node.data?.label ?? actionType ?? node.id) : null;
}

/**
 * ¿El reintento volvería a correr un paso con efecto que ya se intentó?
 *
 * Reanudar desde un nodo hace correr todo lo que sale de él, aunque en la
 * corrida original ese paso ya hubiera arrancado. Si es un cobro, una factura
 * o un envío, repetirlo puede duplicarlo. Los pasos de adentro de un Loop
 * cuentan igual: sus logs se guardan como "<id del Loop>#<ítem>.<paso>".
 */
async function efectoYaIntentadoEnElCamino(params: {
  executionId: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  desde: string;
}): Promise<string | null> {
  const alcanzables = nodosAlcanzablesDesde(params.edges, params.desde);
  const logs = await db
    .select({
      nodeId: workflowExecutionLogs.nodeId,
      status: workflowExecutionLogs.status,
    })
    .from(workflowExecutionLogs)
    .where(eq(workflowExecutionLogs.executionId, params.executionId));
  const intentados = logs.filter((log) => YA_INTENTADO.has(log.status));
  if (intentados.length === 0) {
    return null;
  }
  for (const node of params.nodes) {
    if (!alcanzables.has(node.id)) {
      continue;
    }
    const nombre = efectoYaIntentadoDeNodo(node, intentados);
    if (nombre) {
      return nombre;
    }
  }
  return null;
}

/**
 * Las razones por las que no se puede reanudar desde ese paso: el paso en sí
 * (Unir, ya no existe, mueve plata) y los pasos con efecto que volverían a
 * correr más adelante.
 */
async function rechazoDeReanudacion(params: {
  executionId: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  desde: string;
}): Promise<{ error: NextResponse } | { ok: true }> {
  const paso = validarPasoDeReanudacion(params.nodes, params.desde);
  if ("error" in paso) {
    return paso;
  }
  const repetido = await efectoYaIntentadoEnElCamino(params);
  if (!repetido) {
    return { ok: true };
  }
  return {
    error: NextResponse.json(
      {
        error: `Reanudar desde ahí volvería a correr «${repetido}», que cobra, factura o manda algo, y en esta corrida ya se intentó. Si el intento anterior llegó, se duplica. Revisá en el servicio si llegó; si no llegó, ejecutá el flujo completo.`,
      },
      { status: 409 }
    ),
  };
}

/** Datos tiene que estar disponible para este flujo, igual que en Ejecutar. */
async function compuertaDeDatos(
  request: Request,
  workflow: { id: string; nodes: unknown }
): Promise<
  | { error: NextResponse }
  | { organizationId: string | undefined; canDefineFields: boolean }
> {
  if (!needsDatosContext(workflow.nodes)) {
    return { organizationId: undefined, canDefineFields: false };
  }
  const dataCtx = datosEnabled()
    ? await orgForWorkflowRead(request, workflow.id)
    : null;
  if (!dataCtx) {
    return {
      error: NextResponse.json(
        {
          error:
            "Datos no está disponible para este workflow todavía. No se inició ningún servicio.",
        },
        { status: 409 }
      ),
    };
  }
  return {
    organizationId: dataCtx.organizationId,
    canDefineFields: canDefineDatosFields(dataCtx.memberRole),
  };
}

/** Dueño del flujo o alguien con acceso compartido: el mismo criterio que Ejecutar. */
async function puedeVerCorrida(params: {
  workflowId: string;
  ownerId: string;
  userId: string;
}): Promise<boolean> {
  if (params.ownerId === params.userId) {
    return true;
  }
  const [share] = await db
    .select({ id: workflowShares.id })
    .from(workflowShares)
    .where(
      and(
        eq(workflowShares.workflowId, params.workflowId),
        eq(workflowShares.sharedWithUserId, params.userId)
      )
    )
    .limit(1);
  return Boolean(share);
}

/**
 * Las variables de empresa tienen que estar habilitadas para ejecutar, igual
 * que en el botón Ejecutar. Sin eso no se inicia nada.
 */
async function compuertaDeVariablesDeEmpresa(workflow: {
  id: string;
  userId: string;
  nodes: unknown;
}): Promise<
  | { error: NextResponse }
  | { scope: { userId: string; organizationId: string } | undefined }
> {
  if (companyVariableKeys(workflow.nodes).length === 0) {
    return { scope: undefined };
  }
  const [runScope] = await db
    .select({ organizationId: managementWorkflowScopes.organizationId })
    .from(managementWorkflowScopes)
    .where(eq(managementWorkflowScopes.workflowId, workflow.id));
  const habilitadas =
    runScope &&
    canRunWithCompanyVariables({
      userId: workflow.userId,
      organizationId: runScope.organizationId,
      workflowId: workflow.id,
    });
  if (!habilitadas) {
    return {
      error: NextResponse.json(
        {
          error:
            "Las variables de empresa todavía no están habilitadas para ejecutar. No se inició ningún servicio.",
        },
        { status: 409 }
      ),
    };
  }
  return {
    scope: { userId: workflow.userId, organizationId: runScope.organizationId },
  };
}

/** La corrida con su flujo, o la respuesta de "no existe". */
async function corridaConFlujo(executionId: string): Promise<
  | { error: NextResponse }
  | {
      execution: typeof workflowExecutions.$inferSelect;
      workflow: typeof workflows.$inferSelect;
    }
> {
  const [row] = await db
    .select({
      execution: workflowExecutions,
      workflow: workflows,
    })
    .from(workflowExecutions)
    .innerJoin(workflows, eq(workflows.id, workflowExecutions.workflowId))
    .where(eq(workflowExecutions.id, executionId))
    .limit(1);
  if (!row) {
    return {
      error: NextResponse.json(
        { error: "Corrida no encontrada." },
        { status: 404 }
      ),
    };
  }
  return row;
}

/**
 * El grafo que corrió la corrida original: su versión publicada si la tiene,
 * o el borrador si el flujo nunca se publicó. Un reintento no cambia en
 * silencio lo que se ejecuta.
 */
async function grafoDeLaCorrida(
  workflow: typeof workflows.$inferSelect,
  execution: typeof workflowExecutions.$inferSelect
): Promise<{
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  versionId?: string;
  version?: number;
}> {
  const originalVersion = execution.workflowVersionId
    ? await publishedSnapshot(workflow.id, execution.workflowVersionId)
    : null;
  return {
    nodes: (originalVersion?.nodes ?? workflow.nodes ?? []) as WorkflowNode[],
    edges: (originalVersion?.edges ?? workflow.edges ?? []) as WorkflowEdge[],
    ...(originalVersion
      ? { versionId: originalVersion.id, version: originalVersion.version }
      : {}),
  };
}

/** El paso que pidió el cliente, si vino con nombre válido. */
function nodoPedido(body: unknown): string | undefined {
  const fromNodeId = (body as { fromNodeId?: unknown }).fromNodeId;
  return typeof fromNodeId === "string" && fromNodeId ? fromNodeId : undefined;
}

/** Arma el plan de reanudación desde los registros de la corrida. */
async function planDeReanudacion(
  executionId: string,
  fromNodeId: string | undefined
): Promise<
  { error: NextResponse } | { plan: Extract<ResumePlan, { ok: true }> }
> {
  const logs = await db
    .select({
      nodeId: workflowExecutionLogs.nodeId,
      nodeName: workflowExecutionLogs.nodeName,
      status: workflowExecutionLogs.status,
      output: workflowExecutionLogs.output,
      startedAt: workflowExecutionLogs.startedAt,
    })
    .from(workflowExecutionLogs)
    .where(eq(workflowExecutionLogs.executionId, executionId));

  const plan = buildResumePlan({
    logs,
    ...(fromNodeId ? { fromNodeId } : {}),
  });
  if (!plan.ok) {
    return {
      error: NextResponse.json({ error: plan.reason }, { status: 400 }),
    };
  }
  return { plan };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ executionId: string }> }
) {
  try {
    const { executionId } = await context.params;
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const fromNodeId = nodoPedido(body);

    const corrida = await corridaConFlujo(executionId);
    if ("error" in corrida) {
      return corrida.error;
    }
    const { execution, workflow } = corrida;
    const conAcceso = await puedeVerCorrida({
      workflowId: workflow.id,
      ownerId: workflow.userId,
      userId: session.user.id,
    });
    if (!conAcceso) {
      return NextResponse.json(
        { error: "Sin acceso a esta corrida." },
        { status: 403 }
      );
    }

    const plan = await planDeReanudacion(executionId, fromNodeId);
    if ("error" in plan) {
      return plan.error;
    }
    const resume = plan.plan;

    // El reintento corre la misma versión que corrió la corrida original: un
    // reintento no cambia en silencio lo que se ejecuta.
    const { nodes, edges, versionId, version } = await grafoDeLaCorrida(
      workflow,
      execution
    );
    const reanudable = await rechazoDeReanudacion({
      executionId,
      nodes,
      edges,
      desde: resume.fromNodeId,
    });
    if ("error" in reanudable) {
      return reanudable.error;
    }

    // Mismas compuertas que el botón Ejecutar: variables de empresa y Datos.
    const compuerta = await compuertaDeVariablesDeEmpresa(workflow);
    if ("error" in compuerta) {
      return compuerta.error;
    }
    const companyScope = compuerta.scope;

    const datos = await compuertaDeDatos(request, workflow);
    if ("error" in datos) {
      return datos.error;
    }
    const dataOrganizationId = datos.organizationId;
    const dataCanDefineFields = datos.canDefineFields;

    const run = await startWorkflowRun({
      workflowId: workflow.id,
      nodes,
      edges,
      ...(versionId ? { workflowVersionId: versionId } : {}),
      ...(version ? { workflowVersion: version } : {}),
      runnerUserId: session.user.id,
      input: (execution.input ?? {}) as Record<string, unknown>,
      companyScope,
      dataOrganizationId,
      dataCanDefineFields,
      triggerKind: "retry",
      retryOfExecutionId: executionId,
      retryFromNodeId: resume.fromNodeId,
      resume: {
        fromNodeId: resume.fromNodeId,
        priorOutputs: resume.priorOutputs,
      },
    });

    if (!run.ok) {
      return NextResponse.json(
        { error: run.error, ...(run.extra ?? {}) },
        { status: run.status }
      );
    }

    return NextResponse.json({
      executionId: run.executionId,
      status: "running",
      fromNodeId: resume.fromNodeId,
      repeatsLoopItems: resume.repeatsLoopItems,
    });
  } catch (error) {
    console.error("Failed to retry run:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo reintentar.",
      },
      { status: 500 }
    );
  }
}
