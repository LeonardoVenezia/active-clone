import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { members, projectAccess, projects, users } from "@/lib/db/schema";

/**
 * Accesos por proyecto dentro de una empresa.
 *
 * El rol es de la empresa y no cambia: lo que se tilda acá es a qué proyectos
 * entra cada persona. Dueño y admin entran a todos y no se tildan.
 */

async function soyAdmin(userId: string, organizationId: string) {
  const [fila] = await db
    .select({ role: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1);
  return fila?.role === "owner" || fila?.role === "admin" ? fila.role : null;
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const organizationId = new URL(request.url).searchParams
    .get("organizationId")
    ?.trim();
  if (!organizationId) {
    return NextResponse.json(
      { error: "Falta la empresa." },
      { status: 400 }
    );
  }
  const rol = await soyAdmin(session.user.id, organizationId);
  if (!rol) {
    return NextResponse.json(
      {
        error:
          "Solo el dueño o un admin de la empresa pueden ver los accesos.",
      },
      { status: 403 }
    );
  }

  const proyectos = await db
    .select({
      id: projects.id,
      nombre: projects.name,
      porDefecto: projects.isDefault,
    })
    .from(projects)
    .where(eq(projects.organizationId, organizationId))
    .orderBy(projects.createdAt);

  const gente = await db
    .select({
      userId: members.userId,
      rol: members.role,
      nombre: users.name,
      email: users.email,
    })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.organizationId, organizationId));

  const accesos = await db
    .select({
      projectId: projectAccess.projectId,
      userId: projectAccess.userId,
    })
    .from(projectAccess)
    .innerJoin(projects, eq(projects.id, projectAccess.projectId))
    .where(eq(projects.organizationId, organizationId));

  return NextResponse.json({
    proyectos,
    gente: gente.map((p) => ({
      userId: p.userId,
      rol: p.rol,
      nombre: p.nombre || p.email,
      email: p.email,
      entraATodos: p.rol === "owner" || p.rol === "admin",
      proyectos: accesos
        .filter((a) => a.userId === p.userId)
        .map((a) => a.projectId),
    })),
  });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const projectId =
    typeof body.projectId === "string" ? body.projectId.trim() : "";
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const permitir = body.allow === true;
  if (!projectId || !userId) {
    return NextResponse.json(
      { error: "Faltan el proyecto o la persona." },
      { status: 400 }
    );
  }

  const [proyecto] = await db
    .select({ organizationId: projects.organizationId })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!proyecto) {
    return NextResponse.json({ error: "Ese proyecto no existe." }, { status: 404 });
  }
  const rol = await soyAdmin(session.user.id, proyecto.organizationId);
  if (!rol) {
    return NextResponse.json(
      {
        error:
          "Solo el dueño o un admin de la empresa pueden cambiar accesos.",
      },
      { status: 403 }
    );
  }
  const [persona] = await db
    .select({ rol: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, proyecto.organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1);
  if (!persona) {
    return NextResponse.json(
      { error: "Esa persona no es de la empresa. Invitala primero." },
      { status: 400 }
    );
  }
  if (persona.rol === "owner" || persona.rol === "admin") {
    return NextResponse.json(
      {
        error:
          "El dueño y los admin entran a todos los proyectos: no hay nada que tildar.",
      },
      { status: 400 }
    );
  }

  if (permitir) {
    await db
      .insert(projectAccess)
      .values({
        projectId,
        userId,
        grantedByUserId: session.user.id,
      })
      .onConflictDoNothing();
  } else {
    await db
      .delete(projectAccess)
      .where(
        and(
          eq(projectAccess.projectId, projectId),
          eq(projectAccess.userId, userId)
        )
      );
  }
  return NextResponse.json({ ok: true, projectId, userId, allow: permitir });
}
