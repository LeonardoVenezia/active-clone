import { NextResponse } from "next/server";
import { datosEnabled } from "@/lib/datos/core";
import { pgDatosRepo } from "@/lib/datos/repo";
import { accesoPublico } from "@/lib/recursos/acceso-publico";
import { resolvePublishedPage } from "@/lib/render/data";

/**
 * Datos de una página publicada. La autorización la decide la publicación
 * (slug + modo de acceso); la empresa sale de la fila, nunca del pedido.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const acceso = await accesoPublico(request, slug);
  if (!acceso.ok) {
    return NextResponse.json(
      { error: acceso.error },
      { status: acceso.status }
    );
  }
  const { publicacion } = acceso;
  if (!publicacion.spec) {
    return NextResponse.json(
      { error: "Esta página todavía no tiene contenido." },
      { status: 404 }
    );
  }
  try {
    const plan = await resolvePublishedPage(
      pgDatosRepo,
      publicacion.organizacionId,
      publicacion.spec,
      datosEnabled()
    );
    return NextResponse.json(
      { render: { pagina: publicacion.spec, plan } },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "No pudimos cargar los datos de la página." },
      { status: 503 }
    );
  }
}
