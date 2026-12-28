import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  datosDelete,
  datosEnabled,
  datosGetFields,
  datosList,
  datosSave,
} from "@/lib/datos/core";
import { pgDatosRepo } from "@/lib/datos/repo";
import { resolverBase } from "@/lib/recursos/server";

/**
 * Registros de una base: listar, guardar y borrar.
 *
 * Guardar valida contra los campos definidos (tipos y reglas). Borrar es por
 * clave y nunca toca la colección ni sus campos.
 */

type Ctx = { params: Promise<{ baseId: string }> };

async function baseAutorizada(request: Request, context: Ctx) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return {
      ok: false as const,
      respuesta: NextResponse.json(
        { error: "No hay sesión." },
        { status: 401 }
      ),
    };
  }
  const { baseId } = await context.params;
  const base = await resolverBase(session.user.id, baseId);
  if (!base) {
    return {
      ok: false as const,
      respuesta: NextResponse.json(
        { error: "Esa base no existe o no tenés acceso." },
        { status: 404 }
      ),
    };
  }
  return { ok: true as const, base };
}

export async function GET(request: Request, context: Ctx) {
  const acceso = await baseAutorizada(request, context);
  if (!acceso.ok) {
    return acceso.respuesta;
  }
  if (!datosEnabled()) {
    return NextResponse.json({ enabled: false, fields: null, records: [] });
  }
  const limite = Number(new URL(request.url).searchParams.get("limite") ?? 100);
  const fields = await datosGetFields(
    pgDatosRepo,
    acceso.base.organizationId,
    acceso.base.clave
  );
  const listado = await datosList(pgDatosRepo, acceso.base.organizationId, {
    collection: acceso.base.clave,
    limit: Number.isInteger(limite) ? limite : 100,
  });
  return NextResponse.json({
    enabled: true,
    fields,
    records: listado.success ? listado.records : [],
  });
}

export async function POST(request: Request, context: Ctx) {
  const acceso = await baseAutorizada(request, context);
  if (!acceso.ok) {
    return acceso.respuesta;
  }
  if (!datosEnabled()) {
    return NextResponse.json(
      { error: "Los datos todavía no están habilitados." },
      { status: 404 }
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    clave?: unknown;
    valor?: unknown;
  };
  const guardado = await datosSave(pgDatosRepo, acceso.base.organizationId, {
    collection: acceso.base.clave,
    key: body.clave,
    value: body.valor,
  });
  if (!guardado.success) {
    return NextResponse.json({ error: guardado.error }, { status: 400 });
  }
  return NextResponse.json({ record: guardado.record }, { status: 201 });
}

export async function DELETE(request: Request, context: Ctx) {
  const acceso = await baseAutorizada(request, context);
  if (!acceso.ok) {
    return acceso.respuesta;
  }
  if (!datosEnabled()) {
    return NextResponse.json(
      { error: "Los datos todavía no están habilitados." },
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
  const borrado = await datosDelete(pgDatosRepo, acceso.base.organizationId, {
    collection: acceso.base.clave,
    key: clave,
  });
  if (!borrado.success) {
    return NextResponse.json({ error: borrado.error }, { status: 400 });
  }
  return NextResponse.json({ borrado: true });
}
