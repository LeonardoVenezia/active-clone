import "server-only";

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  apiKeys,
  members,
  projectAccess,
  projects,
  users,
} from "@/lib/db/schema";

/**
 * Autenticación de la superficie MCP.
 *
 * Una clave es de un proyecto. El proyecto sale de la clave y de ningún otro
 * lado: si el pedido manda un header con otro proyecto, se ignora. Además de la
 * clave se verifica que la persona siga entrando a ese proyecto: dueño y admin
 * de la empresa entran a todos; el resto necesita su fila en project_access.
 *
 * Las claves viejas (sin proyecto) siguen funcionando: se resuelven contra el
 * proyecto por defecto de la empresa, que es donde quedó todo lo anterior.
 */

export type McpAuth =
  | {
      ok: true;
      userId: string;
      organizationId: string;
      projectId: string;
      role: string;
      /** Vacío = clave vieja: valen todos los alcances. */
      scopes: string[];
      keyId: string;
    }
  | { ok: false; status: 401 | 403 | 400; error: string };

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const BEARER_RE = /^Bearer\s+(.+)$/i;

/** Bearer token del header Authorization. */
export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = BEARER_RE.exec(header.trim());
  return match ? match[1].trim() : null;
}

const vencida = (fecha: Date): string =>
  `La clave venció el ${fecha.toISOString().slice(0, 10)}, así que ya no entra. ` +
  "La renueva el dueño o un admin del proyecto en la app, Configuración, Claves de agente: " +
  "crea una nueva y borra la vencida.";

const sinAcceso = (proyecto: string): string =>
  `Tu cuenta no entra al proyecto "${proyecto}". ` +
  "El dueño de la empresa lo habilita en la app, Empresa, Accesos: tildá el proyecto para esa persona. " +
  "Si el proyecto es de otra empresa, necesitás una clave de ese proyecto.";

/** Rol y acceso de la persona a un proyecto. */
async function accesoAlProyecto(
  userId: string,
  projectId: string
): Promise<
  | { ok: true; organizationId: string; role: string; nombre: string }
  | { ok: false; error: string }
> {
  const [proyecto] = await db
    .select({
      id: projects.id,
      organizationId: projects.organizationId,
      nombre: projects.name,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  if (!proyecto) {
    return {
      ok: false,
      error:
        "El proyecto de esta clave ya no existe. Pedile una clave nueva al dueño del proyecto.",
    };
  }
  const [miembro] = await db
    .select({ role: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, proyecto.organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1);
  if (!miembro) {
    return { ok: false, error: sinAcceso(proyecto.nombre) };
  }
  if (miembro.role === "owner" || miembro.role === "admin") {
    return {
      ok: true,
      organizationId: proyecto.organizationId,
      role: miembro.role,
      nombre: proyecto.nombre,
    };
  }
  const [permiso] = await db
    .select({ projectId: projectAccess.projectId })
    .from(projectAccess)
    .where(
      and(
        eq(projectAccess.projectId, proyecto.id),
        eq(projectAccess.userId, userId)
      )
    )
    .limit(1);
  if (!permiso) {
    return { ok: false, error: sinAcceso(proyecto.nombre) };
  }
  return {
    ok: true,
    organizationId: proyecto.organizationId,
    role: miembro.role,
    nombre: proyecto.nombre,
  };
}

/** Proyecto por defecto de una empresa, para claves viejas. */
async function proyectoPorDefecto(
  organizationId: string
): Promise<{ id: string; nombre: string } | null> {
  const [proyecto] = await db
    .select({ id: projects.id, nombre: projects.name })
    .from(projects)
    .where(
      and(
        eq(projects.organizationId, organizationId),
        eq(projects.isDefault, true)
      )
    )
    .limit(1);
  return proyecto ?? null;
}

export async function authenticateMcp(request: Request): Promise<McpAuth> {
  const token = bearerToken(request);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error:
        "Falta la API key. Mandá el header Authorization: Bearer wfb_... con una clave de la app (menú del usuario, API Keys).",
    };
  }
  const [key] = await db
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
      organizationId: apiKeys.organizationId,
      projectId: apiKeys.projectId,
      scopes: apiKeys.scopes,
      expiresAt: apiKeys.expiresAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hashKey(token)))
    .limit(1);
  if (!key) {
    return {
      ok: false,
      status: 401,
      error:
        "API key inválida. Puede haberse borrado o estar mal copiada: creá una nueva en la app, menú del usuario, API Keys.",
    };
  }
  if (key.expiresAt && key.expiresAt.getTime() <= Date.now()) {
    return { ok: false, status: 401, error: vencida(key.expiresAt) };
  }
  const [user] = await db
    .select({ id: users.id, isAnonymous: users.isAnonymous })
    .from(users)
    .where(eq(users.id, key.userId))
    .limit(1);
  if (!user || user.isAnonymous) {
    return {
      ok: false,
      status: 403,
      error:
        "La clave no pertenece a una cuenta con proyecto. Entrá a la app con una cuenta real y emití la clave desde ahí.",
    };
  }
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, key.id));

  const scopes = Array.isArray(key.scopes) ? key.scopes : [];

  // Clave de proyecto: manda la clave, no el header.
  if (key.projectId) {
    const acceso = await accesoAlProyecto(user.id, key.projectId);
    if (!acceso.ok) {
      return { ok: false, status: 403, error: acceso.error };
    }
    return {
      ok: true,
      userId: user.id,
      organizationId: acceso.organizationId,
      projectId: key.projectId,
      role: acceso.role,
      scopes,
      keyId: key.id,
    };
  }

  // Clave vieja: empresa en la clave o por membresía, y el proyecto por defecto.
  return await accesoPorEmpresa({ key, user, scopes, request });
}

/** Camino de las claves viejas: la empresa sale de la clave o de la membresía. */
async function accesoPorEmpresa({
  key,
  user,
  scopes,
  request,
}: {
  key: { id: string; organizationId: string | null };
  user: { id: string };
  scopes: string[];
  request: Request;
}): Promise<McpAuth> {
  let organizationId = key.organizationId;
  if (!organizationId) {
    const membresias = await db
      .select({ id: members.organizationId })
      .from(members)
      .where(eq(members.userId, user.id));
    if (membresias.length === 0) {
      return {
        ok: false,
        status: 403,
        error:
          "La cuenta no pertenece a ningún proyecto. Creá uno en la app o pedile al dueño que te invite.",
      };
    }
    const pedida = request.headers.get("x-empresa")?.trim();
    if (!pedida && membresias.length > 1) {
      return {
        ok: false,
        status: 400,
        error:
          "La cuenta pertenece a varios proyectos. Emití una clave por proyecto desde la app, menú del usuario, API Keys.",
      };
    }
    organizationId = membresias[0].id;
  }
  const proyecto = await proyectoPorDefecto(organizationId);
  if (!proyecto) {
    return {
      ok: false,
      status: 403,
      error:
        "La empresa de esta clave todavía no tiene un proyecto. Creá uno en la app y emití la clave de nuevo.",
    };
  }
  const acceso = await accesoAlProyecto(user.id, proyecto.id);
  if (!acceso.ok) {
    return { ok: false, status: 403, error: acceso.error };
  }
  return {
    ok: true,
    userId: user.id,
    organizationId,
    projectId: proyecto.id,
    role: acceso.role,
    scopes,
    keyId: key.id,
  };
}
