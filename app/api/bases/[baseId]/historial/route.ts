import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { dataRecordChanges } from "@/lib/db/schema";
import { resolverBase } from "@/lib/recursos/server";

/**
 * El historial de un registro: qué cambió, cuándo y quién.
 *
 * Se pide por la clave del registro dentro de una base. Devuelve los cambios
 * más nuevos primero, con el antes y el después de cada campo.
 */

type Ctx = { params: Promise<{ baseId: string }> };

export async function GET(request: Request, context: Ctx) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }
  const { baseId } = await context.params;
  const base = await resolverBase(session.user.id, baseId);
  if (!base) {
    return NextResponse.json(
      { error: "Esa base no existe o no tenés acceso." },
      { status: 404 }
    );
  }
  const clave = new URL(request.url).searchParams.get("clave") ?? "";
  if (!clave) {
    return NextResponse.json(
      { error: "Falta la clave del registro." },
      { status: 400 }
    );
  }
  try {
    const cambios = await db
      .select({
        id: dataRecordChanges.id,
        accion: dataRecordChanges.action,
        quien: dataRecordChanges.actorLabel,
        cuando: dataRecordChanges.changedAt,
        cambios: dataRecordChanges.changes,
      })
      .from(dataRecordChanges)
      .where(
        and(
          eq(dataRecordChanges.organizationId, base.organizationId),
          eq(dataRecordChanges.collection, base.clave),
          eq(dataRecordChanges.recordKey, clave)
        )
      )
      .orderBy(desc(dataRecordChanges.changedAt))
      .limit(100);
    return NextResponse.json({ clave, cambios });
  } catch {
    return NextResponse.json(
      { error: "No pudimos leer el historial." },
      { status: 503 }
    );
  }
}
