import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  members,
  organizations,
  projectAccess,
  projects,
  users,
} from "@/lib/db/schema";
import { generateId } from "@/lib/utils/id";

/**
 * Proyectos: la unidad visible de la app.
 *
 * Una persona ve los proyectos de sus empresas a los que entra: dueño y admin
 * entran a todos; el resto, a los que tiene tildados en Accesos. La empresa
 * sigue existiendo abajo como grupo de personas, pero no se muestra.
 */

type Fila = {
  id: string;
  nombre: string;
  organizacionId: string;
  organizacion: string;
  rol: string;
  porDefecto: boolean;
};

const slug = (nombre: string) =>
  `${
    nombre
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "proyecto"
  }-${Math.random().toString(36).slice(2, 7)}`;

/** Empresa personal de la persona, creada la primera vez que hace falta. */
async function empresaPropia(userId: string, nombre: string) {
  const [membresia] = await db
    .select({ organizationId: members.organizationId, role: members.role })
    .from(members)
    .where(eq(members.userId, userId))
    .limit(1);
  if (membresia) {
    return { organizationId: membresia.organizationId, role: membresia.role };
  }
  const organizationId = generateId();
  await db.transaction(async (tx) => {
    await tx.insert(organizations).values({
      id: organizationId,
      name: nombre,
      slug: slug(nombre),
      createdAt: new Date(),
    });
    await tx.insert(members).values({
      id: generateId(),
      organizationId,
      userId,
      role: "owner",
      createdAt: new Date(),
    });
  });
  return { organizationId, role: "owner" };
}

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const misEmpresas = await db
    .select({
      organizationId: members.organizationId,
      role: members.role,
      organizacion: organizations.name,
    })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(eq(members.userId, userId));
  if (misEmpresas.length === 0) {
    return NextResponse.json([]);
  }
  const ids = misEmpresas.map((m) => m.organizationId);
  const todos = await db
    .select({
      id: projects.id,
      nombre: projects.name,
      organizacionId: projects.organizationId,
      porDefecto: projects.isDefault,
    })
    .from(projects)
    .where(inArray(projects.organizationId, ids))
    .orderBy(projects.createdAt);

  const conAcceso = await db
    .select({ projectId: projectAccess.projectId })
    .from(projectAccess)
    .where(eq(projectAccess.userId, userId));
  const tildados = new Set(conAcceso.map((a) => a.projectId));

  const filas: Fila[] = [];
  for (const proyecto of todos) {
    const empresa = misEmpresas.find(
      (m) => m.organizationId === proyecto.organizacionId
    );
    if (!empresa) {
      continue;
    }
    const entra =
      empresa.role === "owner" ||
      empresa.role === "admin" ||
      tildados.has(proyecto.id);
    if (!entra) {
      continue;
    }
    filas.push({
      id: proyecto.id,
      nombre: proyecto.nombre,
      organizacionId: proyecto.organizacionId,
      organizacion: empresa.organizacion,
      rol: empresa.role,
      porDefecto: proyecto.porDefecto,
    });
  }
  return NextResponse.json(filas);
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user || session.user.isAnonymous) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const nombre =
    typeof body.name === "string" && body.name.trim()
      ? body.name.trim().slice(0, 80)
      : "Mi proyecto";

  const [usuario] = await db
    .select({ nombre: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);
  const empresa = await empresaPropia(
    session.user.id,
    usuario?.nombre?.trim() || usuario?.email || "Mi empresa"
  );

  const id = generateId();
  await db.transaction(async (tx) => {
    await tx.insert(projects).values({
      id,
      organizationId: empresa.organizationId,
      name: nombre,
      createdByUserId: session.user.id,
      isDefault: false,
    });
    await tx.insert(projectAccess).values({
      projectId: id,
      userId: session.user.id,
      grantedByUserId: session.user.id,
    });
  });
  return NextResponse.json({ id, nombre });
}

/** Borrar un proyecto: sólo el dueño de la empresa, y nunca el último. */
export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const projectId = new URL(request.url).searchParams.get("id")?.trim();
  if (!projectId) {
    return NextResponse.json({ error: "Falta el proyecto." }, { status: 400 });
  }
  const [proyecto] = await db
    .select({
      id: projects.id,
      organizationId: projects.organizationId,
      porDefecto: projects.isDefault,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!proyecto) {
    return NextResponse.json(
      { error: "Ese proyecto no existe." },
      { status: 404 }
    );
  }
  const [membresia] = await db
    .select({ role: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, proyecto.organizationId),
        eq(members.userId, session.user.id)
      )
    )
    .limit(1);
  if (membresia?.role !== "owner") {
    return NextResponse.json(
      { error: "Sólo el dueño de la empresa puede borrar un proyecto." },
      { status: 403 }
    );
  }
  if (proyecto.porDefecto) {
    return NextResponse.json(
      {
        error:
          "Ese es el proyecto por defecto de la empresa y no se borra. Borrá los demás o renombralo.",
      },
      { status: 400 }
    );
  }
  await db.delete(projects).where(eq(projects.id, projectId));
  return NextResponse.json({ ok: true });
}
