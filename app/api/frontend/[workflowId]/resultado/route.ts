import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { workflowAccessFacts } from "@/lib/datos/access";
import { decideWorkflowOrg } from "@/lib/datos/frontend";
import { db } from "@/lib/db";
import { workflowExecutions } from "@/lib/db/schema";
import { redactSensitiveData } from "@/lib/utils/redact";

/**
 * Resultado de una corrida para la página del workflow.
 *
 * La página no habla con la base: llama al workflow, espera acá y muestra lo
 * que el workflow devuelve. La autorización es la misma que la del panel
 * (sesión, dueño o compartido, empresa asignada y membresía) y además la
 * ejecución tiene que ser de ESTE workflow, para que el id de otra corrida no
 * sirva de puerta.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;
    const executionId =
      new URL(request.url).searchParams.get("executionId") ?? "";
    if (!executionId) {
      return NextResponse.json(
        { error: "Falta executionId." },
        { status: 400 }
      );
    }
    const { facts } = await workflowAccessFacts(request, workflowId);
    const organizationId = decideWorkflowOrg(facts);
    if (!organizationId) {
      return NextResponse.json(
        { error: "Sin acceso a este workflow." },
        { status: 403 }
      );
    }
    const [execution] = await db
      .select({
        status: workflowExecutions.status,
        output: workflowExecutions.output,
        error: workflowExecutions.error,
      })
      .from(workflowExecutions)
      .where(
        and(
          eq(workflowExecutions.id, executionId),
          eq(workflowExecutions.workflowId, workflowId)
        )
      )
      .limit(1);
    if (!execution) {
      return NextResponse.json(
        { error: "No existe esa ejecución." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      {
        status: execution.status,
        output: execution.output ?? null,
        error: execution.error ? redactSensitiveData(execution.error) : null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "No pudimos leer el resultado." },
      { status: 503 }
    );
  }
}
