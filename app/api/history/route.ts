import { desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { workflowExecutions, workflowShares, workflows } from "@/lib/db/schema";

export type HistoryRun = {
  id: string;
  workflowId: string;
  workflowName: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
  duration: string | null;
  triggerKind: string | null;
  workflowVersion: number | null;
  retryOfExecutionId: string | null;
  retryFromNodeId: string | null;
  failure: {
    nodeId: string;
    nodeName: string;
    business: { title: string; detail: string; hint: string };
    attempts?: number;
    streak?: number;
    notified?: boolean;
  } | null;
};

/**
 * Historial del usuario: sus flujos y los que le compartieron. Cada corrida
 * trae, si falló, qué paso falló y el texto de negocio (el detalle técnico se
 * pide al abrir la corrida).
 */
export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const url = new URL(request.url);
    const workflowId = url.searchParams.get("workflowId");

    const owned = await db
      .select({ id: workflows.id, name: workflows.name })
      .from(workflows)
      .where(eq(workflows.userId, session.user.id));
    const shared = await db
      .select({ id: workflows.id, name: workflows.name })
      .from(workflowShares)
      .innerJoin(workflows, eq(workflows.id, workflowShares.workflowId))
      .where(eq(workflowShares.sharedWithUserId, session.user.id));

    const visible = new Map<string, string>();
    for (const row of [...owned, ...shared]) {
      visible.set(row.id, row.name);
    }

    if (workflowId && !visible.has(workflowId)) {
      return NextResponse.json(
        { error: "Flujo no encontrado." },
        { status: 404 }
      );
    }

    const ids = workflowId ? [workflowId] : [...visible.keys()];
    if (ids.length === 0) {
      return NextResponse.json({ runs: [], workflows: [] });
    }

    const rows = await db
      .select()
      .from(workflowExecutions)
      .where(inArray(workflowExecutions.workflowId, ids))
      .orderBy(desc(workflowExecutions.startedAt))
      .limit(50);

    const runs: HistoryRun[] = rows.map((row) => ({
      id: row.id,
      workflowId: row.workflowId,
      workflowName: visible.get(row.workflowId) ?? "Flujo",
      status: row.status,
      startedAt: row.startedAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      duration: row.duration,
      triggerKind: row.triggerKind,
      workflowVersion: row.workflowVersion,
      retryOfExecutionId: row.retryOfExecutionId,
      retryFromNodeId: row.retryFromNodeId,
      failure: row.failure
        ? {
            nodeId: row.failure.nodeId,
            nodeName: row.failure.nodeName,
            business: row.failure.business,
            attempts: row.failure.attempts,
            streak: row.failure.streak,
            notified: row.failure.notified,
          }
        : null,
    }));

    return NextResponse.json({
      runs,
      workflows: [...visible.entries()].map(([id, name]) => ({ id, name })),
    });
  } catch (error) {
    console.error("Failed to load history:", error);
    return NextResponse.json(
      { error: "No pudimos cargar el historial." },
      { status: 500 }
    );
  }
}
