import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { db } from "@/lib/db";
import {
  dataBases,
  members,
  organizations,
  projectAccess,
  projects,
} from "@/lib/db/schema";

/**
 * Acceso a un proyecto, en un solo lugar.
 *
 * La regla es la misma que ya usan /api/projects y la página del proyecto:
 * dueño y admin de la empresa entran a todos sus proyectos; el resto necesita
 * su fila en project_access. Todo se decide acá, en el servidor, con la sesión.
 */

export type ProyectoVisible = {
  id: string;
  nombre: string;
  organizacionId: string;
  organizacion: string;
  rol: string;
  porDefecto: boolean;
};

/** Los proyectos a los que la persona entra, con su empresa y su rol. */
export async function proyectosVisibles(
  userId: string
): Promise<ProyectoVisible[]> {
  const misEmpresas = await db
    .select({ organizationId: members.organizationId, role: members.role })
    .from(members)
    .where(eq(members.userId, userId));
  if (misEmpresas.length === 0) {
    return [];
  }
  const orgIds = misEmpresas.map((e) => e.organizationId);
  const filas = await db
    .select({
      id: projects.id,
      nombre: projects.name,
      organizacionId: projects.organizationId,
      organizacion: organizations.name,
      porDefecto: projects.isDefault,
    })
    .from(projects)
    .innerJoin(organizations, eq(organizations.id, projects.organizationId))
    .where(inArray(projects.organizationId, orgIds));

  const conAcceso = await db
    .select({ projectId: projectAccess.projectId })
    .from(projectAccess)
    .where(
      and(
        eq(projectAccess.userId, userId),
        inArray(
          projectAccess.projectId,
          filas.map((f) => f.id)
        )
      )
    );
  const permitidos = new Set(conAcceso.map((a) => a.projectId));
  return filas
    .map((f) => {
      const rol = misEmpresas.find(
        (e) => e.organizationId === f.organizacionId
      )?.role;
      return { ...f, rol: rol ?? "member" };
    })
    .filter(
      (f) => f.rol === "owner" || f.rol === "admin" || permitidos.has(f.id)
    )
    .sort(
      (a, b) =>
        a.organizacion.localeCompare(b.organizacion) ||
        a.nombre.localeCompare(b.nombre)
    );
}

/** El proyecto, si la persona entra. Null en cualquier otro caso. */
export async function proyectoParaUsuario(
  userId: string,
  projectId: string
): Promise<ProyectoVisible | null> {
  const visibles = await proyectosVisibles(userId);
  return visibles.find((p) => p.id === projectId) ?? null;
}

/** El proyecto por defecto de una empresa (donde caen las filas viejas sin proyecto). */
export async function proyectoPorDefecto(
  organizationId: string
): Promise<string | null> {
  const [fila] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.organizationId, organizationId),
        eq(projects.isDefault, true)
      )
    )
    .limit(1);
  return fila?.id ?? null;
}

/** Un proyecto cualquiera de la empresa, para cuando no hay uno por defecto. */
export async function proyectoDeEmpresa(
  organizationId: string
): Promise<string | null> {
  const [fila] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.organizationId, organizationId))
    .limit(1);
  return fila?.id ?? null;
}

/** La empresa a la que está asignado un workflow (null si nunca se asignó). */
export async function empresaDeWorkflow(
  workflowId: string
): Promise<string | null> {
  const [fila] = await db
    .select({ organizationId: managementWorkflowScopes.organizationId })
    .from(managementWorkflowScopes)
    .where(eq(managementWorkflowScopes.workflowId, workflowId))
    .limit(1);
  return fila?.organizationId ?? null;
}

export type BaseDeDatos = {
  id: string;
  nombre: string;
  clave: string;
  organizationId: string;
  projectId: string | null;
  proyecto: string | null;
};

/** La base, si la persona entra a su proyecto. Null en cualquier otro caso. */
export async function resolverBase(
  userId: string,
  baseId: string
): Promise<BaseDeDatos | null> {
  const [base] = await db
    .select({
      id: dataBases.id,
      nombre: dataBases.name,
      clave: dataBases.collection,
      organizationId: dataBases.organizationId,
      projectId: dataBases.projectId,
      proyecto: projects.name,
    })
    .from(dataBases)
    .leftJoin(projects, eq(projects.id, dataBases.projectId))
    .where(eq(dataBases.id, baseId))
    .limit(1);
  if (!base) {
    return null;
  }
  const proyecto = base.projectId
    ? await proyectoParaUsuario(userId, base.projectId)
    : null;
  return proyecto ? base : null;
}
