import { NextResponse } from "next/server";
import { datosEnabled, datosGetFields, datosSave } from "@/lib/datos/core";
import { validateAgainstFields } from "@/lib/datos/fields";
import { frontendViewFromNodes } from "@/lib/datos/frontend";
import { pgDatosRepo } from "@/lib/datos/repo";
import { accesoPublico, mismoOrigen } from "@/lib/recursos/acceso-publico";
import { iniciarCorridaDePagina } from "@/lib/recursos/correr";

type Leido =
  | { ok: true; values: unknown }
  | { ok: false; respuesta: NextResponse };

/** El cuerpo del formulario, con sus topes. */
async function leerValores(request: Request): Promise<Leido> {
  const raw = await request.text();
  if (raw.length > 20_000) {
    return {
      ok: false,
      respuesta: NextResponse.json(
        { error: "El formulario es demasiado grande." },
        { status: 413 }
      ),
    };
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      respuesta: NextResponse.json(
        { error: "Formulario inválido." },
        { status: 400 }
      ),
    };
  }
  return { ok: true, values: (body as { values?: unknown } | null)?.values };
}

/**
 * Envía el formulario de una página publicada: valida contra los campos de la
 * colección, guarda y, si la página lo pide, corre el workflow.
 */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: guardar y, si corresponde, correr el workflow, en una sola pasada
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
  if (!view?.showForm) {
    return NextResponse.json(
      { error: "Esta página no tiene formulario." },
      { status: 404 }
    );
  }
  const leido = await leerValores(request);
  if (!leido.ok) {
    return leido.respuesta;
  }
  const values = leido.values;
  const fields = await datosGetFields(
    pgDatosRepo,
    publicacion.organizacionId,
    view.collection
  );
  if (!fields) {
    return NextResponse.json(
      { error: "La colección todavía no tiene campos definidos." },
      { status: 400 }
    );
  }
  const checked = validateAgainstFields(fields, values);
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: 400 });
  }
  const keyValue = view.keyField ? checked.value[view.keyField] : undefined;
  if (view.keyField && (keyValue === undefined || keyValue === "")) {
    return NextResponse.json(
      { error: `Falta el campo "${view.keyField}", que se usa como clave.` },
      { status: 400 }
    );
  }
  const key = view.keyField
    ? String(keyValue)
    : `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const saved = await datosSave(pgDatosRepo, publicacion.organizacionId, {
    collection: view.collection,
    key,
    value: checked.value,
  });
  if (!saved.success) {
    return NextResponse.json({ error: saved.error }, { status: 400 });
  }
  if (!view.runOnSubmit) {
    return NextResponse.json({ saved: true, key });
  }
  const runInput: Record<string, string> = {};
  for (const [k, v] of Object.entries(checked.value)) {
    runInput[k] = String(v);
  }
  const run = await iniciarCorridaDePagina(publicacion, runInput);
  if (!run.ok) {
    return NextResponse.json(
      {
        saved: true,
        key,
        started: false,
        error: "Se guardó, pero no se pudo iniciar el workflow.",
      },
      { status: 502 }
    );
  }
  return NextResponse.json({ saved: true, key, started: true });
}
