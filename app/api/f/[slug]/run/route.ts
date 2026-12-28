import { NextResponse } from "next/server";
import { accesoPublico, mismoOrigen } from "@/lib/recursos/acceso-publico";
import { iniciarCorridaDePagina } from "@/lib/recursos/correr";

/**
 * Corre el workflow de una página publicada. Mismo origen obligatorio; el
 * cuerpo sólo puede traer `input`, que el disparador Manual vuelve a validar.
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
  const acceso = await accesoPublico(request, slug);
  if (!acceso.ok) {
    return NextResponse.json(
      { error: acceso.error },
      { status: acceso.status }
    );
  }
  const raw = await request.text();
  let input: Record<string, unknown> = {};
  if (raw.trim()) {
    if (raw.length > 20_000) {
      return NextResponse.json(
        { error: "El pedido es demasiado grande." },
        { status: 413 }
      );
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
    }
    const candidate = (body as { input?: unknown } | null)?.input;
    if (candidate !== undefined) {
      if (
        typeof candidate !== "object" ||
        candidate === null ||
        Array.isArray(candidate)
      ) {
        return NextResponse.json(
          { error: "input tiene que ser un objeto." },
          { status: 400 }
        );
      }
      input = candidate as Record<string, unknown>;
    }
  }
  const run = await iniciarCorridaDePagina(acceso.publicacion, input);
  if (!run.ok) {
    return NextResponse.json({ error: run.error }, { status: run.status });
  }
  return NextResponse.json({ executionId: run.executionId, status: "running" });
}
