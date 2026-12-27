import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { db } from "@/lib/db";
import { validateWorkflowIntegrations } from "@/lib/db/integrations";
import { members, projects, workflows } from "@/lib/db/schema";
import { generateId } from "@/lib/utils/id";

// Helper function to create a default trigger node
function createDefaultTriggerNode() {
  return {
    id: nanoid(),
    type: "trigger" as const,
    position: { x: 0, y: 0 },
    data: {
      label: "",
      description: "",
      type: "trigger" as const,
      config: { triggerType: "Manual", placeholder: true },
      status: "idle" as const,
    },
  };
}

/** "Untitled Workflow" pasa a "Untitled N" con la cantidad de workflows del usuario. */
async function nombreDelWorkflow(
  pedido: unknown,
  userId: string
): Promise<string> {
  if (pedido !== "Untitled Workflow") {
    return String(pedido);
  }
  const userWorkflows = await db.query.workflows.findMany({
    where: eq(workflows.userId, userId),
  });
  return `Untitled ${userWorkflows.length + 1}`;
}

/** Proyecto pedido (si es de una empresa donde es miembro) o el de la empresa. */
async function resolverProyecto(
  body: { projectId?: unknown; organizationId?: unknown },
  userId: string
): Promise<string | null> {
  const pedidoProyecto =
    typeof body.projectId === "string" ? body.projectId.trim() : "";
  if (pedidoProyecto) {
    const [fila] = await db
      .select({ id: projects.id, organizationId: projects.organizationId })
      .from(projects)
      .innerJoin(
        members,
        and(
          eq(members.organizationId, projects.organizationId),
          eq(members.userId, userId)
        )
      )
      .where(eq(projects.id, pedidoProyecto))
      .limit(1);
    if (fila) {
      return fila.id;
    }
  }
  if (typeof body.organizationId !== "string" || !body.organizationId) {
    return null;
  }
  const [porDefecto] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.organizationId, body.organizationId),
        eq(projects.isDefault, true)
      )
    )
    .limit(1);
  return porDefecto?.id ?? null;
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();

    if (!(body.name && body.nodes && body.edges)) {
      return NextResponse.json(
        { error: "Name, nodes, and edges are required" },
        { status: 400 }
      );
    }

    if (
      body.organizationId !== undefined &&
      (typeof body.organizationId !== "string" ||
        session.user.isAnonymous ||
        !(await db.query.members.findFirst({
          where: and(
            eq(members.userId, session.user.id),
            eq(members.organizationId, body.organizationId)
          ),
        })))
    ) {
      return NextResponse.json(
        { error: "Sin acceso a esta empresa." },
        { status: 403 }
      );
    }

    // Validate that all integrationIds in nodes belong to the current user
    const validation = await validateWorkflowIntegrations(
      body.nodes,
      session.user.id
    );
    if (!validation.valid) {
      return NextResponse.json(
        { error: "Invalid integration references in workflow" },
        { status: 403 }
      );
    }

    // Ensure there's always a trigger node (only add one if nodes array is empty)
    let nodes = body.nodes;
    if (nodes.length === 0) {
      nodes = [createDefaultTriggerNode()];
    }

    const workflowName = await nombreDelWorkflow(body.name, session.user.id);

    // Nodes from API/agent callers may lack data.type (the UI always sets
    // it); without it the executor silently skips the node. Normalize at
    // write time so every saved workflow is runnable.
    const normalizedNodes = (nodes as Record<string, unknown>[]).map((n) => ({
      ...n,
      data: {
        ...(n.data as Record<string, unknown>),
        type: (n.data as Record<string, unknown> | undefined)?.type ?? n.type,
      },
    }));

    // Generate workflow ID first
    const workflowId = generateId();

    // El proyecto del workflow: el que venga del pedido (si es de una empresa
    // donde la persona es miembro) o el proyecto por defecto de la empresa.
    const projectId = await resolverProyecto(body, session.user.id);

    const newWorkflow = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(workflows)
        .values({
          id: workflowId,
          name: workflowName,
          description: body.description,
          nodes: normalizedNodes,
          edges: body.edges,
          userId: session.user.id,
          ...(projectId ? { projectId } : {}),
        })
        .returning();
      if (body.organizationId) {
        await tx.insert(managementWorkflowScopes).values({
          workflowId,
          organizationId: body.organizationId,
          assignedBy: session.user.id,
        });
      }
      return created;
    });

    return NextResponse.json({
      ...newWorkflow,
      createdAt: newWorkflow.createdAt.toISOString(),
      updatedAt: newWorkflow.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error("Failed to create workflow:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to create workflow",
      },
      { status: 500 }
    );
  }
}
