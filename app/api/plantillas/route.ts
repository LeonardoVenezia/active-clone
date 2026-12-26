import { NextResponse } from "next/server";

import { CATALOGO, resumen } from "@/lib/plantillas/catalogo";

// GET /api/plantillas — catálogo de plantillas nuestras (público, sin datos de usuarios).
export async function GET() {
  return NextResponse.json({ plantillas: CATALOGO.map(resumen) });
}
