import { NextResponse } from "next/server";
import { datosEnabled, datosSave } from "@/lib/datos/core";
import { frontendViewFromNodes } from "@/lib/datos/frontend";
import { pgDatosRepo } from "@/lib/datos/repo";
import { accesoPublico, mismoOrigen } from "@/lib/recursos/acceso-publico";

/**
 * Aplica una acción de fila declarada por la página publicada: escribe
 * actionField=<acción> en ese registro y no toca nada más.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  if (!mismoOrigen(request)) {
    return NextResponse.json(
      { error: "Origen no permitido." },
      { status: 403 }
    );
  }
  if (!datosEnabled()) {
    return NextResponse.json(
      { error: "Los datos todavía no están habilitados." },
      { status: 404 }
    );
  }
  const acceso = await accesoPublico(request, slug);
  if (!acceso.ok) {
    return NextResponse.json(
      { error: acceso.error },
      { status: acceso.status }
    );
  }
  const { publicacion } = acceso;
  const view = frontendViewFromNodes(publicacion.nodes);
  if (!view || view.actions.length === 0) {
    return NextResponse.json(
      { error: "Esta página no tiene acciones." },
      { status: 404 }
    );
  }
  const raw = await request.text();
  if (raw.length > 2000) {
    return NextResponse.json(
      { error: "Pedido demasiado grande." },
      { status: 413 }
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const actionId = (body as { action?: unknown } | null)?.action;
  const key = (body as { key?: unknown } | null)?.key;
  const declarada =
    typeof actionId === "string"
      ? view.actions.find((a) => a.id === actionId)
      : undefined;
  if (!declarada) {
    return NextResponse.json(
      { error: "Esa acción no está declarada en esta página." },
      { status: 400 }
    );
  }
  if (typeof key !== "string" || !key.trim() || key.length > 200) {
    return NextResponse.json(
      { error: "Falta el registro sobre el que actuar." },
      { status: 400 }
    );
  }
  const actual = await pgDatosRepo.get(
    publicacion.organizacionId,
    view.collection,
    key
  );
  if (!actual) {
    return NextResponse.json(
      { error: "Ese registro ya no existe." },
      { status: 404 }
    );
  }
  const base =
    actual.value &&
    typeof actual.value === "object" &&
    !Array.isArray(actual.value)
      ? (actual.value as Record<string, unknown>)
      : { valor: actual.value };
  const saved = await datosSave(pgDatosRepo, publicacion.organizacionId, {
    collection: view.collection,
    key,
    value: { ...base, [view.actionField]: declarada.id },
  });
  if (!saved.success) {
    return NextResponse.json({ error: saved.error }, { status: 400 });
  }
  return NextResponse.json({ saved: true, key, action: declarada.id });
}
