import { eq, inArray, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { dataRecords } from "@/lib/datos/schema";
import { db } from "@/lib/db";
import { dataBases } from "@/lib/db/schema";
import { collectionFromName } from "@/lib/recursos/referencias";
import { proyectoParaUsuario, proyectosVisibles } from "@/lib/recursos/server";
import { generateId } from "@/lib/utils/id";

/**
 * Bases de datos de la empresa: el listado que ve una persona y el alta de una
 * base nueva.
 *
 * Todo sale de la sesión: las empresas y los proyectos donde la persona entra.
 * El nombre visible lo elige la persona; la clave interna (la que usan los
 * nodos y data_records) se deriva de ese nombre y no se puede repetir dentro de
 * la misma empresa.
 */

type Fila = {
  id: string;
  nombre: string;
  clave: string;
  proyectoId: string | null;
  proyecto: string;
  organizacion: string;
  registros: number;
};

export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }
  try {
    const proyectos = await proyectosVisibles(session.user.id);
    if (proyectos.length === 0) {
      return NextResponse.json({ bases: [], proyectos: [] });
    }
    const orgIds = [...new Set(proyectos.map((p) => p.organizacionId))];
    const bases = await db
      .select({
        id: dataBases.id,
        nombre: dataBases.name,
        clave: dataBases.collection,
        proyectoId: dataBases.projectId,
        organizacionId: dataBases.organizationId,
      })
      .from(dataBases)
      .where(inArray(dataBases.organizationId, orgIds));

    // Registros y campos por base, en dos consultas agregadas.
    const conteos = await db
      .select({
        organizacionId: dataRecords.organizationId,
        clave: dataRecords.collection,
        registros: sql<number>`count(*)::int`,
      })
      .from(dataRecords)
      .where(inArray(dataRecords.organizationId, orgIds))
      .groupBy(dataRecords.organizationId, dataRecords.collection);
    const registrosPorBase = new Map(
      conteos.map((c) => [
        `${c.organizacionId}:${c.clave}`,
        Number(c.registros),
      ])
    );

    const filas: Fila[] = bases.map((b) => {
      const proyecto =
        proyectos.find((p) => p.id === b.proyectoId) ??
        proyectos.find(
          (p) => p.organizacionId === b.organizacionId && p.porDefecto
        ) ??
        proyectos.find((p) => p.organizacionId === b.organizacionId);
      return {
        id: b.id,
        nombre: b.nombre,
        clave: b.clave,
        proyectoId: proyecto?.id ?? null,
        proyecto: proyecto?.nombre ?? "Sin proyecto",
        organizacion: proyecto?.organizacion ?? "",
        registros: registrosPorBase.get(`${b.organizacionId}:${b.clave}`) ?? 0,
      };
    });
    filas.sort(
      (a, b) =>
        a.organizacion.localeCompare(b.organizacion) ||
        a.proyecto.localeCompare(b.proyecto) ||
        a.nombre.localeCompare(b.nombre)
    );
    return NextResponse.json({
      bases: filas,
      proyectos: proyectos.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        organizacion: p.organizacion,
      })),
    });
  } catch {
    return NextResponse.json(
      { error: "No pudimos cargar las bases." },
      { status: 503 }
    );
  }
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "No hay sesión." }, { status: 401 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      proyectoId?: unknown;
      nombre?: unknown;
    };
    const nombre =
      typeof body.nombre === "string" ? body.nombre.trim().slice(0, 60) : "";
    if (!nombre) {
      return NextResponse.json(
        { error: "Ponele un nombre a la base." },
        { status: 400 }
      );
    }
    const proyectoId =
      typeof body.proyectoId === "string" ? body.proyectoId : "";
    if (!proyectoId) {
      return NextResponse.json(
        { error: "Elegí el proyecto de la base." },
        { status: 400 }
      );
    }
    const proyecto = await proyectoParaUsuario(session.user.id, proyectoId);
    if (!proyecto) {
      return NextResponse.json(
        { error: "No tenés acceso a ese proyecto." },
        { status: 403 }
      );
    }
    const existentes = await db
      .select({ clave: dataBases.collection })
      .from(dataBases)
      .where(eq(dataBases.organizationId, proyecto.organizacionId));
    const clave = collectionFromName(
      nombre,
      existentes.map((e) => e.clave)
    );
    const [creada] = await db
      .insert(dataBases)
      .values({
        id: generateId(),
        organizationId: proyecto.organizacionId,
        projectId: proyecto.id,
        name: nombre,
        collection: clave,
        createdByUserId: session.user.id,
      })
      .returning({
        id: dataBases.id,
        nombre: dataBases.name,
        clave: dataBases.collection,
      });
    return NextResponse.json({ base: creada }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "No pudimos crear la base." },
      { status: 503 }
    );
  }
}
