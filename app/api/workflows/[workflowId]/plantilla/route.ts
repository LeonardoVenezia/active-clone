import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { workflowShares, workflows } from "@/lib/db/schema";
import { exportarPlantilla } from "@/lib/plantillas/formato";

async function tieneAccesoCompartido(workflowId: string, userId: string): Promise<boolean> {
  const share = await db.query.workflowShares.findFirst({
    where: and(
      eq(workflowShares.workflowId, workflowId),
      eq(workflowShares.sharedWithUserId, userId)
    ),
  });
  return !!share;
}

// GET /api/workflows/[workflowId]/plantilla — exporta el workflow como archivo de plantilla.
export async function GET(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  const { workflowId } = await context.params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workflow = await db.query.workflows.findFirst({
    where: eq(workflows.id, workflowId),
  });
  if (!workflow) {
    return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
  }
  const propio = workflow.userId === session.user.id;
  if (!propio && !(await tieneAccesoCompartido(workflowId, session.user.id))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const slug = workflow.name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  const plantilla = exportarPlantilla(
    {
      nombre: workflow.name,
      descripcion: workflow.description ?? "",
      nodos: workflow.nodes as unknown[],
      edges: workflow.edges as unknown[],
    },
    { id: slug || `workflow-${workflow.id}` }
  );

  return new NextResponse(JSON.stringify(plantilla, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${plantilla.id}.plantilla.json"`,
    },
  });
}
