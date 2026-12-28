import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { frontends, workflows } from "@/lib/db/schema";
import { hashClave } from "./publicacion";
import { accessFrom, slugFor } from "./referencias";
import { empresaDeWorkflow } from "./server";

/**
 * Cambiar un frontend: nombre, workflow, modo de acceso, publicar y despublicar.
 *
 * Vive acá y no en el route handler porque lo usan dos: el PATCH de la consola
 * y la herramienta MCP pagina_publicar. Una sola lógica para las dos.
 *
 * Publicar es la única acción que puede dejar una página visible desde afuera,
 * así que pide dos cosas: un workflow elegido (es el que corren los botones) y,
 * si el acceso es con clave, una clave. Despublicar apaga la página pero no
 * borra el slug: al volver a publicar, el link es el mismo.
 */

function slugAleatorio(): string {
  const alfabeto = "abcdefghijklmnopqrstuvwxyz0123456789";
  let salida = "";
  for (let i = 0; i < 6; i += 1) {
    salida += alfabeto[Math.floor(Math.random() * alfabeto.length)];
  }
  return salida;
}

type Cambios = Partial<typeof frontends.$inferInsert>;

export type FrontendActualizado = {
  id: string;
  nombre: string;
  slug: string | null;
  access: string;
  active: boolean;
};

export type ResultadoFrontend =
  | { ok: true; frontend: FrontendActualizado }
  | { ok: false; status: number; error: string };

/** El nombre, si viene con algo. */
function nombreDe(body: Record<string, unknown>): string | undefined {
  return typeof body.nombre === "string" && body.nombre.trim()
    ? body.nombre.trim().slice(0, 60)
    : undefined;
}

/** La clave nueva, ya hasheada. Falla si es demasiado corta. */
function claveDe(
  body: Record<string, unknown>
): { ok: true; hash?: string } | { ok: false; error: string } {
  if (typeof body.clave !== "string" || !body.clave.trim()) {
    return { ok: true };
  }
  const clave = body.clave.trim();
  if (clave.length < 6) {
    return {
      ok: false,
      error: "La clave tiene que tener al menos 6 caracteres.",
    };
  }
  return { ok: true, hash: hashClave(clave.slice(0, 200)) };
}

/** El workflow elegido, si es de este proyecto (o legado de la misma empresa). */
async function workflowValido(
  workflowId: string,
  actual: typeof frontends.$inferSelect
): Promise<boolean> {
  const [flujo] = await db
    .select({ id: workflows.id, projectId: workflows.projectId })
    .from(workflows)
    .where(eq(workflows.id, workflowId))
    .limit(1);
  if (!flujo) {
    return false;
  }
  if (flujo.projectId === actual.projectId) {
    return true;
  }
  // Los workflows viejos no tienen proyecto: se aceptan si son de la misma empresa.
  return (
    flujo.projectId === null &&
    (await empresaDeWorkflow(workflowId)) === actual.organizationId
  );
}

/**
 * Aplica los cambios a un frontend. `organizationId` acota la búsqueda cuando
 * quien llama no es una sesión de la consola (por ejemplo, la superficie MCP):
 * un frontend de otra empresa responde igual que uno inexistente.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: una sola pasada de validación y armado del cambio, con cada regla en su helper
export async function actualizarFrontend(
  frontendId: string,
  body: Record<string, unknown>,
  options: { organizationId?: string } = {}
): Promise<ResultadoFrontend> {
  const [actual] = await db
    .select()
    .from(frontends)
    .where(eq(frontends.id, frontendId))
    .limit(1);
  if (
    !actual ||
    (options.organizationId && actual.organizationId !== options.organizationId)
  ) {
    return { ok: false, status: 404, error: "Ese frontend no existe." };
  }

  const cambios: Cambios = { updatedAt: new Date() };

  const nombre = nombreDe(body);
  if (nombre) {
    cambios.name = nombre;
  }
  const clave = claveDe(body);
  if (!clave.ok) {
    return { ok: false, status: 400, error: clave.error };
  }
  if (clave.hash) {
    cambios.passwordHash = clave.hash;
  }
  if (body.access !== undefined) {
    cambios.access = accessFrom(body.access);
  }
  if (typeof body.workflowId === "string" || body.workflowId === null) {
    const workflowId =
      typeof body.workflowId === "string" && body.workflowId
        ? body.workflowId
        : null;
    if (workflowId && !(await workflowValido(workflowId, actual))) {
      return {
        ok: false,
        status: 400,
        error: "Ese workflow no es de este proyecto.",
      };
    }
    cambios.workflowId = workflowId;
  }

  const accessFinal = cambios.access ?? accessFrom(actual.access);
  const hashFinal = cambios.passwordHash ?? actual.passwordHash;
  if (accessFinal === "clave" && !hashFinal) {
    return {
      ok: false,
      status: 400,
      error: "Para el acceso con clave, escribí una clave.",
    };
  }

  if (body.publicar === true) {
    const workflowId = cambios.workflowId ?? actual.workflowId;
    if (!workflowId) {
      return {
        ok: false,
        status: 400,
        error:
          "Elegí el workflow que corre la página antes de publicarla: son sus botones.",
      };
    }
    cambios.active = true;
    cambios.publishedAt = new Date();
    cambios.slug =
      actual.slug ?? slugFor(cambios.name ?? actual.name, slugAleatorio());
  }
  if (body.publicar === false) {
    cambios.active = false;
  }

  const [guardado] = await db
    .update(frontends)
    .set(cambios)
    .where(eq(frontends.id, frontendId))
    .returning({
      id: frontends.id,
      nombre: frontends.name,
      slug: frontends.slug,
      access: frontends.access,
      active: frontends.active,
    });
  return { ok: true, frontend: guardado };
}
