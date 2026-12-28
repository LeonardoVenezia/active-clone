import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { datosEnabled, datosGetFields, datosList } from "@/lib/datos/core";
import { pgDatosRepo } from "@/lib/datos/repo";
import { resolverBase } from "@/lib/recursos/server";

/**
 * Una base: su nombre, sus campos y sus últimos registros.
 *
 * Todo se decide con la sesión: la base tiene que existir y su proyecto tiene
 * que estar entre los que la persona puede abrir.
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
  if (!datosEnabled()) {
    return NextResponse.json({
      base,
      fields: null,
      records: [],
      enabled: false,
    });
  }
  const fields = await datosGetFields(
    pgDatosRepo,
    base.organizationId,
    base.clave
  );
  const listado = await datosList(pgDatosRepo, base.organizationId, {
    collection: base.clave,
    limit: 100,
  });
  return NextResponse.json({
    base,
    enabled: true,
    fields,
    records: listado.success ? listado.records : [],
  });
}
