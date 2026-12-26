import { NextResponse } from "next/server";

import { getPlantilla } from "@/lib/plantillas/catalogo";

// GET /api/plantillas/[id] — el archivo de la plantilla, listo para descargar e importar.
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const plantilla = getPlantilla(id);
  if (!plantilla) {
    return NextResponse.json({ error: "Plantilla no encontrada" }, { status: 404 });
  }
  return new NextResponse(JSON.stringify(plantilla, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${plantilla.id}.plantilla.json"`,
    },
  });
}
