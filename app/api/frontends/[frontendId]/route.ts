import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { frontends, workflows } from "@/lib/db/schema";
import { hashClave } from "@/lib/recursos/publicacion";
import { accessFrom, slugFor } from "@/lib/recursos/referencias";
import { empresaDeWorkflow, proyectoParaUsuario } from "@/lib/recursos/server";

/**
 * Un frontend: cambiar su nombre, su workflow, su modo de acceso y publicarlo.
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

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: una sola pasada de validación y armado del cambio, con cada regla en su helper
export async function PATCH(
  request: Request,
  context: { params: Promise<{ frontendId: string }> }
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }
  const { frontendId } = await context.params;
  const [actual] = await db
    .select()
    .from(frontends)
    .where(eq(frontends.id, frontendId))
    .limit(1);
  if (!actual) {
    return NextResponse.json(
      { error: "Ese frontend no existe." },
      { status: 404 }
    );
  }
  const proyecto = actual.projectId
    ? await proyectoParaUsuario(session.user.id, actual.projectId)
    : null;
  if (!proyecto) {
    return NextResponse.json(
      { error: "No tenés acceso a ese frontend." },
      { status: 403 }
    );
  }

  const body = ((await request.json().catch(() => ({}))) ?? {}) as Record<
    string,
    unknown
  >;
  const cambios: Cambios = { updatedAt: new Date() };

  const nombre = nombreDe(body);
  if (nombre) {
    cambios.name = nombre;
  }
  const clave = claveDe(body);
  if (!clave.ok) {
    return NextResponse.json({ error: clave.error }, { status: 400 });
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
      return NextResponse.json(
        { error: "Ese workflow no es de este proyecto." },
        { status: 400 }
      );
    }
    cambios.workflowId = workflowId;
  }

  const accessFinal = cambios.access ?? accessFrom(actual.access);
  const hashFinal = cambios.passwordHash ?? actual.passwordHash;
  if (accessFinal === "clave" && !hashFinal) {
    return NextResponse.json(
      { error: "Para el acceso con clave, escribí una clave." },
      { status: 400 }
    );
  }

  if (body.publicar === true) {
    const workflowId = cambios.workflowId ?? actual.workflowId;
    if (!workflowId) {
      return NextResponse.json(
        {
          error:
            "Elegí el workflow que corre la página antes de publicarla: son sus botones.",
        },
        { status: 400 }
      );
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
  return NextResponse.json({ frontend: guardado });
}
