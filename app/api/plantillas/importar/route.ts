import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";
import { validarPlantilla } from "@/lib/plantillas/formato";
import { crearWorkflowDesdePlantilla } from "@/lib/plantillas/importar";
import { getOrgContext } from "@/lib/org-utils";

// POST /api/plantillas/importar — importa un archivo de plantilla y crea el workflow.
export async function POST(request: Request) {
  try {
    const ctx = await getOrgContext(request);
    if (!ctx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => null)) as
      | (Record<string, unknown> & { organizationId?: unknown })
      | null;
    if (!body) {
      return NextResponse.json({ error: "Falta el archivo de la plantilla." }, { status: 400 });
    }

    const validacion = validarPlantilla(body);
    if (!validacion.ok) {
      return NextResponse.json({ error: validacion.error }, { status: 400 });
    }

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
      plantilla: validacion.plantilla,
      userId: ctx.userId,
      organizationId,
    });
    return NextResponse.json(creado);
  } catch (error) {
    console.error("Failed to import template:", error);
    return NextResponse.json({ error: "No pudimos importar la plantilla." }, { status: 500 });
  }
}
