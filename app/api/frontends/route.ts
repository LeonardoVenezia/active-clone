import { eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { frontends, workflows } from "@/lib/db/schema";
import { accessFrom } from "@/lib/recursos/referencias";
import { proyectoParaUsuario, proyectosVisibles } from "@/lib/recursos/server";
import { generateId } from "@/lib/utils/id";

/**
 * Frontends de la empresa: el listado y el alta.
 *
 * Un frontend nace sin publicar (sin slug, con acceso "miembros") y apunta a un
 * workflow que es el que corren sus botones. La publicación se maneja aparte,
 * con su propio endpoint, para que crear una página nunca la haga pública.
 */

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }
  try {
    const proyectos = await proyectosVisibles(session.user.id);
    if (proyectos.length === 0) {
      return NextResponse.json({ frontends: [], proyectos: [] });
    }
    const orgIds = [...new Set(proyectos.map((p) => p.organizacionId))];
    const flujos = await db
      .select({
        id: workflows.id,
        nombre: workflows.name,
        proyectoId: workflows.projectId,
      })
      .from(workflows)
      .where(
        inArray(
          workflows.projectId,
          proyectos.map((p) => p.id)
        )
      );
    const filas = await db
      .select({
        id: frontends.id,
        nombre: frontends.name,
        proyectoId: frontends.projectId,
        organizacionId: frontends.organizationId,
        workflowId: frontends.workflowId,
        slug: frontends.slug,
        access: frontends.access,
        active: frontends.active,
        publishedAt: frontends.publishedAt,
      })
      .from(frontends)
      .where(inArray(frontends.organizationId, orgIds));
    return NextResponse.json({
      frontends: filas.map((f) => {
        const proyecto =
          proyectos.find((p) => p.id === f.proyectoId) ??
          proyectos.find(
            (p) => p.organizacionId === f.organizacionId && p.porDefecto
          ) ??
          proyectos.find((p) => p.organizacionId === f.organizacionId);
        return {
          id: f.id,
          nombre: f.nombre,
          proyectoId: proyecto?.id ?? null,
          proyecto: proyecto?.nombre ?? "Sin proyecto",
          organizacion: proyecto?.organizacion ?? "",
          workflowId: f.workflowId,
          slug: f.slug,
          access: accessFrom(f.access),
          publicado: f.active && !!f.slug,
          publicadoEn: f.publishedAt ? f.publishedAt.toISOString() : null,
        };
      }),
      proyectos: proyectos.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        organizacion: p.organizacion,
      })),
      flujos,
    });
  } catch {
    return NextResponse.json(
      { error: "No pudimos cargar los frontends." },
      { status: 503 }
    );
  }
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      proyectoId?: unknown;
      nombre?: unknown;
      workflowId?: unknown;
    };
    const nombre =
      typeof body.nombre === "string" ? body.nombre.trim().slice(0, 60) : "";
    if (!nombre) {
      return NextResponse.json(
        { error: "Ponele un nombre al frontend." },
        { status: 400 }
      );
    }
    const proyectoId =
      typeof body.proyectoId === "string" ? body.proyectoId : "";
    const proyecto = proyectoId
      ? await proyectoParaUsuario(session.user.id, proyectoId)
      : null;
    if (!proyecto) {
      return NextResponse.json(
        { error: "Elegí un proyecto al que tengas acceso." },
        { status: 403 }
      );
    }
    // El workflow es opcional al crear, pero si viene tiene que ser del mismo proyecto.
    const workflowId =
      typeof body.workflowId === "string" && body.workflowId
        ? body.workflowId
        : null;
    if (workflowId) {
      const [flujo] = await db
        .select({ id: workflows.id })
        .from(workflows)
        .where(eq(workflows.id, workflowId))
        .limit(1);
      if (!flujo) {
        return NextResponse.json(
          { error: "Ese workflow no existe." },
          { status: 400 }
        );
      }
    }
    const [creado] = await db
      .insert(frontends)
      .values({
        id: generateId(),
        organizationId: proyecto.organizacionId,
        projectId: proyecto.id,
        name: nombre,
        workflowId,
        access: "miembros",
        active: false,
        createdByUserId: session.user.id,
      })
      .returning({ id: frontends.id, nombre: frontends.name });
    return NextResponse.json({ frontend: creado }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "No pudimos crear el frontend." },
      { status: 503 }
    );
  }
}
