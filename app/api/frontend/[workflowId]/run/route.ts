import { NextResponse } from "next/server";
import { workflowAccessFacts } from "@/lib/datos/access";
import { authorizeFrontendRun } from "@/lib/datos/frontend";
import { pageSpecFromNodes } from "@/lib/render/published";
import { POST as executeWorkflowRoute } from "../../../workflow/[workflowId]/execute/route";

// Run a workflow from its Frontend page. Dedicated route: it applies the full
// Frontend authorization on the server (session, owner/share, org scope AND
// org membership, Frontend node with the button on, same origin) and only then
// delegates to the normal execute route. El cuerpo sólo puede traer `input`:
// los datos que el formulario de la página manda al workflow. La ruta de
// ejecución los vuelve a validar contra el disparador Manual, así que la
// página no puede inventar campos. The normal builder route keeps its own,
// unchanged scope.
export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await context.params;
    const { facts, nodes } = await workflowAccessFacts(request, workflowId);
    const decision = authorizeFrontendRun({
      facts,
      nodes,
      requestOrigin: request.headers.get("origin"),
      urlOrigin: new URL(request.url).origin,
      spec: pageSpecFromNodes(nodes),
    });
    if (!decision.ok) {
      return NextResponse.json(
        { error: decision.reason },
        { status: decision.status }
      );
    }
    // Datos que manda la página (opcional). Sólo el objeto `input`.
    let input: Record<string, unknown> = {};
    const raw = await request.text();
    if (raw.trim().length > 0) {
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
        return NextResponse.json(
          { error: "Pedido inválido." },
          { status: 400 }
        );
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
    const headers = new Headers(request.headers);
    headers.set("content-type", "application/json");
    // Lo que corre un cliente es la versión publicada, no el borrador.
    headers.set("x-active-clone-run", "published");
    headers.delete("content-length");
    const forwarded = new Request(
      new URL(
        `/api/workflow/${encodeURIComponent(workflowId)}/execute`,
        request.url
      ),
      { method: "POST", headers, body: JSON.stringify({ input }) }
    );
    return await executeWorkflowRoute(forwarded, {
      params: Promise.resolve({ workflowId }),
    });
  } catch {
    return NextResponse.json({ error: "No se pudo iniciar." }, { status: 503 });
  }
}
