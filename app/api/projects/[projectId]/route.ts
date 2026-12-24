import { and, asc, count, desc, eq, isNull, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  members,
  organizations,
  projectAccess,
  projects,
  workflows,
} from "@/lib/db/schema";
import { dataRecords } from "@/lib/datos/schema";

/**
 * Un proyecto con lo que le pertenece: sus workflows y sus colecciones de
 * Datos. El acceso se revisa igual que en la pantalla de accesos: dueño y
 * admin de la empresa entran a todo; el resto necesita su fila en
 * project_access. Borrar y crear siguen en /api/projects.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }

  const [proyecto] = await db
    .select({
      id: projects.id,
      nombre: projects.name,
      organizacionId: projects.organizationId,
      porDefecto: projects.isDefault,
      organizacion: organizations.name,
    })
    .from(projects)
    .innerJoin(organizations, eq(organizations.id, projects.organizationId))
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!proyecto) {
    return NextResponse.json(
      { error: "Ese proyecto no existe." },
      { status: 404 }
    );
  }

  const [membresia] = await db
    .select({ rol: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, proyecto.organizacionId),
        eq(members.userId, session.user.id)
      )
    )
    .limit(1);
  if (!membresia) {
    return NextResponse.json(
      { error: "Ese proyecto no es de tu cuenta." },
      { status: 403 }
    );
  }
  const esDuenioOAdmin = membresia.rol === "owner" || membresia.rol === "admin";
  if (!esDuenioOAdmin) {
    const [acceso] = await db
      .select({ projectId: projectAccess.projectId })
      .from(projectAccess)
      .where(
        and(
          eq(projectAccess.projectId, projectId),
          eq(projectAccess.userId, session.user.id)
        )
      )
      .limit(1);
    if (!acceso) {
      return NextResponse.json(
        {
          error:
            "No tenés acceso a este proyecto. Te lo da el dueño o un admin de la empresa, en Personas y accesos.",
        },
        { status: 403 }
      );
    }
  }

  const items = await db
    .select({
      id: workflows.id,
      nombre: workflows.name,
      activo: workflows.active,
      actualizado: workflows.updatedAt,
    })
    .from(workflows)
    .where(eq(workflows.projectId, projectId))
    .orderBy(desc(workflows.updatedAt))
    .limit(200);

  // Los registros viejos no tienen project_id: caen a la empresa, igual que en
  // el resto del código.
  const alcance = or(
    eq(dataRecords.projectId, projectId),
    and(
      isNull(dataRecords.projectId),
      eq(dataRecords.organizationId, proyecto.organizacionId)
    )
  );
  const filas = await db
    .select({ coleccion: dataRecords.collection, registros: count() })
    .from(dataRecords)
    .where(alcance)
    .groupBy(dataRecords.collection)
    .orderBy(asc(dataRecords.collection));

  return NextResponse.json({
    proyecto,
    rol: membresia.rol,
    workflows: items,
    colecciones: filas
      .filter((f) => !f.coleccion.startsWith("$"))
      .map((f) => ({ coleccion: f.coleccion, registros: Number(f.registros) })),
  });
}
