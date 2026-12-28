import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { workflowExecutions } from "@/lib/db/schema";
import { accesoPublico } from "@/lib/recursos/acceso-publico";
import { redactSensitiveData } from "@/lib/utils/redact";

/**
 * Resultado de una corrida para la página publicada. La ejecución tiene que
 * ser de ESTE workflow: el id de otra corrida no sirve de puerta.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const executionId =
    new URL(request.url).searchParams.get("executionId") ?? "";
  if (!executionId) {
    return NextResponse.json({ error: "Falta executionId." }, { status: 400 });
  }
  const acceso = await accesoPublico(request, slug);
  if (!acceso.ok) {
    return NextResponse.json(
      { error: acceso.error },
      { status: acceso.status }
    );
  }
  const [ejecucion] = await db
    .select({
      status: workflowExecutions.status,
      output: workflowExecutions.output,
      error: workflowExecutions.error,
    })
    .from(workflowExecutions)
    .where(
      and(
        eq(workflowExecutions.id, executionId),
        eq(workflowExecutions.workflowId, acceso.publicacion.workflowId)
      )
    )
    .limit(1);
  if (!ejecucion) {
    return NextResponse.json(
      { error: "No existe esa ejecución." },
      { status: 404 }
    );
  }
  return NextResponse.json({
    status: ejecucion.status,
    output: ejecucion.output ?? null,
    ...(ejecucion.error ? { error: redactSensitiveData(ejecucion.error) } : {}),
  });
}
