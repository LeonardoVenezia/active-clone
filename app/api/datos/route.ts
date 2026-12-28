import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { orgForWorkflowRead } from "@/lib/datos/access";
import { datosEnabled, datosGetFields, datosList } from "@/lib/datos/core";
import { frontendViewFromNodes } from "@/lib/datos/frontend";
import { pgDatosRepo } from "@/lib/datos/repo";
import { db } from "@/lib/db";
import { workflowExecutionLogs, workflowExecutions } from "@/lib/db/schema";
import { paginaDeWorkflow } from "@/lib/recursos/resolver";
import { resolvePublishedPage } from "@/lib/render/data";
import {
  integrationFromActionType,
  solutionConfigFromNodes,
} from "@/lib/soluciones/config";
import {
  type FuenteOutcome,
  type FuenteView,
  fuentesView,
} from "@/lib/soluciones/fuentes-view";
import { redactSensitiveData } from "@/lib/utils/redact";
import { getIntegrationLabels } from "@/plugins/registry";

// Read-only data for the Frontend page of ONE workflow. Query: workflowId only.
// Organization and collection both come from the server copy of the workflow
// (scope + Frontend node config); nothing else in the request can choose them.
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: una sola lectura con sus guards (acceso, panel genérico, página publicada, fuentes)
export async function GET(request: Request) {
  try {
    const workflowId =
      new URL(request.url).searchParams.get("workflowId") || "";
    const ctx = workflowId
      ? await orgForWorkflowRead(request, workflowId)
      : null;
    if (!ctx) {
      return NextResponse.json(
        { error: "Sin acceso a los datos de esta empresa." },
        { status: 403 }
      );
    }
    const view = frontendViewFromNodes(ctx.nodes);
    // Slots declarativos de diseño de la solución (nodo "Solución", servidor).
    const solution = solutionConfigFromNodes(ctx.nodes);
    // Una página json-render publicada no necesita el panel genérico: puede
    // vivir sin colección (por ejemplo, una página que sólo llama al workflow).
    const pagina = await paginaDeWorkflow(ctx.nodes, ctx.organizationId);
    const publishedSpec = pagina?.spec ?? null;
    // Datos apagado: una página publicada igual se resuelve, porque puede no
    // tocar colecciones (por ejemplo, una que sólo llama al workflow).
    const enabled = datosEnabled();
    if (!(enabled || publishedSpec)) {
      return NextResponse.json({ enabled: false, records: [] });
    }
    if (!(view || publishedSpec)) {
      return NextResponse.json(
        {
          error:
            "Este workflow no tiene un nodo Frontend válido. Revisá que exista y que la colección use solo minúsculas, números y guion bajo (_).",
        },
        { status: 404 }
      );
    }
    const result =
      enabled && view
        ? await datosList(pgDatosRepo, ctx.organizationId, {
            collection: view.collection,
            limit: 50,
          })
        : null;
    if (result && !result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    const fields =
      enabled && view?.showForm
        ? await datosGetFields(pgDatosRepo, ctx.organizationId, view.collection)
        : null;
    const viewWithSlots = solution?.frontend
      ? { ...view, solution: solution.frontend }
      : view;
    // Fuentes de la solución con su estado visible (desactivada / sin datos /
    // error / al día), derivado de la config y del último run: el panel del
    // cliente nunca muestra un vacío ambiguo como si fuera éxito.
    const sources = await sourcesViewForWorkflow(workflowId, solution);
    // Página json-render publicada (si el workflow tiene una): el panel
    // genérico queda como fallback y no se toca.
    const spec = publishedSpec;
    const render = spec
      ? {
          pagina: spec,
          plan: await resolvePublishedPage(
            pgDatosRepo,
            ctx.organizationId,
            spec
          ),
        }
      : undefined;
    return NextResponse.json(
      {
        enabled,
        view: enabled && view ? viewWithSlots : null,
        canRun: true,
        fields,
        records: result?.records ?? [],
        ...(sources ? { sources } : {}),
        ...(render ? { render } : {}),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "No pudimos cargar los datos." },
      { status: 503 }
    );
  }
}

/** Estados visibles de las fuentes declaradas, a partir del último run. */
async function sourcesViewForWorkflow(
  workflowId: string,
  solution: ReturnType<typeof solutionConfigFromNodes>
): Promise<FuenteView[] | undefined> {
  if (!solution || Object.keys(solution.sources).length === 0) {
    return;
  }
  const lastExecution = await db.query.workflowExecutions.findFirst({
    where: eq(workflowExecutions.workflowId, workflowId),
    orderBy: [desc(workflowExecutions.startedAt)],
  });
  const logs = lastExecution
    ? await db.query.workflowExecutionLogs.findMany({
        where: eq(workflowExecutionLogs.executionId, lastExecution.id),
        orderBy: [desc(workflowExecutionLogs.timestamp)],
      })
    : [];
  const outcomeFor = (integration: string): FuenteOutcome => {
    const log = logs.find(
      (l) => integrationFromActionType(l.nodeType) === integration
    );
    if (!log) {
      return null;
    }
    if (log.status === "success") {
      return { status: "success", at: log.timestamp.toISOString() };
    }
    return {
      status: "error",
      error: redactSensitiveData(log.error || ""),
      at: log.timestamp.toISOString(),
    };
  };
  return fuentesView(solution, outcomeFor, getIntegrationLabels());
}
