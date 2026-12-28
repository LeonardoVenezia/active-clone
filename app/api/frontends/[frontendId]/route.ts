import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { frontends } from "@/lib/db/schema";
import { actualizarFrontend } from "@/lib/recursos/frontends";
import { proyectoParaUsuario } from "@/lib/recursos/server";

/**
 * Un frontend: cambiar su nombre, su workflow, su modo de acceso y publicarlo.
 *
 * Publicar es la única acción que puede dejar una página visible desde afuera,
 * así que pide dos cosas: un workflow elegido (es el que corren los botones) y,
 * si el acceso es con clave, una clave. Despublicar apaga la página pero no
 * borra el slug: al volver a publicar, el link es el mismo.
 */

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
    .select({ projectId: frontends.projectId })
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
  const resultado = await actualizarFrontend(frontendId, body);
  if (!resultado.ok) {
    return NextResponse.json(
      { error: resultado.error },
      { status: resultado.status }
    );
  }
  return NextResponse.json({ frontend: resultado.frontend });
}
