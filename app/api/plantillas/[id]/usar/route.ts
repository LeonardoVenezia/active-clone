import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";
import { getPlantilla } from "@/lib/plantillas/catalogo";
import { crearWorkflowDesdePlantilla } from "@/lib/plantillas/importar";
import { getOrgContext } from "@/lib/org-utils";

// POST /api/plantillas/[id]/usar — crea el workflow para el usuario logueado.
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await getOrgContext(request);
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const plantilla = getPlantilla(id);
    if (!plantilla) {
      return NextResponse.json({ error: "Plantilla no encontrada" }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as { organizationId?: unknown };
    const organizationId =
      typeof body.organizationId === "string" && body.organizationId
        ? body.organizationId
        : (ctx.activeOrganizationId ?? null);
    if (organizationId) {
      const member = await db.query.members.findFirst({
        where: and(eq(members.userId, ctx.userId), eq(members.organizationId, organizationId)),
      });
      if (!member) {
        return NextResponse.json({ error: "Sin acceso a esta empresa." }, { status: 403 });
      }
    }

    const creado = await crearWorkflowDesdePlantilla({
      plantilla,
      userId: ctx.userId,
      organizationId,
    });
    return NextResponse.json(creado);
  } catch (error) {
    console.error("Failed to use template:", error);
    return NextResponse.json({ error: "No pudimos crear el workflow." }, { status: 500 });
  }
}
