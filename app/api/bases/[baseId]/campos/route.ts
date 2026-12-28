import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  datosDefineFieldsList,
  datosEnabled,
  datosGetFields,
} from "@/lib/datos/core";
import { pgDatosRepo } from "@/lib/datos/repo";
import { resolverBase } from "@/lib/recursos/server";

/**
 * Los campos de una base: leerlos y reemplazarlos.
 *
 * Reemplazar campos NO toca los registros que ya existen: la regla nueva se
 * aplica al próximo guardado. Por eso el editor puede avisar qué registros
 * viejos quedarían fuera de la regla, pero nunca los reescribe.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ baseId: string }> }
) {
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
  const fields = await datosGetFields(
    pgDatosRepo,
    base.organizationId,
    base.clave
  );
  return NextResponse.json({ fields });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ baseId: string }> }
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }
  if (!datosEnabled()) {
    return NextResponse.json(
      { error: "Los datos todavía no están habilitados." },
      { status: 404 }
    );
  }
  const { baseId } = await context.params;
  const base = await resolverBase(session.user.id, baseId);
  if (!base) {
    return NextResponse.json(
      { error: "Esa base no existe o no tenés acceso." },
      { status: 404 }
    );
  }
  const body = (await request.json().catch(() => ({}))) as { fields?: unknown };
  const guardado = await datosDefineFieldsList(
    pgDatosRepo,
    base.organizationId,
    { collection: base.clave, fields: body.fields }
  );
  if (!guardado.success) {
    return NextResponse.json({ error: guardado.error }, { status: 400 });
  }
  return NextResponse.json({ fields: guardado.fields });
}
