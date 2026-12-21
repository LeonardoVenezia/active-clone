import { NextResponse } from "next/server";
import { workflowAccessFacts } from "@/lib/datos/access";
import { datosEnabled, datosGetFields, datosSave } from "@/lib/datos/core";
import { validateAgainstFields } from "@/lib/datos/fields";
import {
  authorizeFrontendSubmit,
  frontendViewFromNodes,
} from "@/lib/datos/frontend";
import { pgDatosRepo } from "@/lib/datos/repo";
import { POST as executeWorkflowRoute } from "../../../workflow/[workflowId]/execute/route";

// Send the form of a Frontend page. Server-side only decisions: session,
// owner/share, org scope AND membership, same origin, form switched on in the
// Frontend node. The organization and collection come from the server copy of
// the workflow; the body only supplies the field values, which are checked
// against the collection's defined fields (unknown fields are rejected).
// If the node asks for it, the workflow then runs with the validated values
// as its trigger input (the Manual trigger's own inputFields rules still apply).

type Rechazo = { ok: false; response: NextResponse };
type Valores = {
  ok: true;
  value: Record<string, unknown>;
  key: string;
};

function rechazo(error: string, status: number): Rechazo {
  return { ok: false, response: NextResponse.json({ error }, { status }) };
}

/** Lee el cuerpo, lo valida contra los campos de la colección y devuelve la clave. */
async function leerValores(
  request: Request,
  organizationId: string,
  view: { collection: string; keyField?: string }
): Promise<Valores | Rechazo> {
  const raw = await request.text();
  if (raw.length > 20_000) {
    return rechazo("El formulario es demasiado grande.", 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return rechazo("Formulario inválido.", 400);
  }
  const values = (body as { values?: unknown } | null)?.values;
  const fields = await datosGetFields(
    pgDatosRepo,
    organizationId,
    view.collection
  );
  if (!fields) {
    return rechazo(
      "La colección todavía no tiene campos definidos. Definilos con un nodo Datos (Definir campos).",
      400
    );
  }
  const checked = validateAgainstFields(fields, values);
  if (!checked.ok) {
    return rechazo(checked.error, 400);
  }
  const keyValue = view.keyField ? checked.value[view.keyField] : undefined;
  if (view.keyField && (keyValue === undefined || keyValue === "")) {
    return rechazo(
      `Falta el campo "${view.keyField}", que se usa como clave.`,
      400
    );
  }
  const key = view.keyField
    ? String(keyValue)
    : `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { ok: true, value: checked.value, key };
}

/** Corre el workflow con los valores guardados. Devuelve si la corrida arrancó. */
async function iniciarCorrida(
  request: Request,
  workflowId: string,
  value: Record<string, unknown>
): Promise<boolean> {
  // Flat text values, as the Manual trigger expects; if it declares inputFields it keeps only those keys.
  const runInput: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    runInput[k] = String(v);
  }
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  const forwarded = new Request(
    new URL(
      `/api/workflow/${encodeURIComponent(workflowId)}/execute`,
      request.url
    ),
    { method: "POST", headers, body: JSON.stringify({ input: runInput }) }
  );
  const run = await executeWorkflowRoute(forwarded, {
    params: Promise.resolve({ workflowId }),
  });
  return run.ok;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ workflowId: string }> }
) {
  try {
    if (!datosEnabled()) {
      return NextResponse.json(
        { error: "Los datos todavía no están habilitados." },
        { status: 404 }
      );
    }
    const { workflowId } = await context.params;
    const { facts, nodes } = await workflowAccessFacts(request, workflowId);
    const decision = authorizeFrontendSubmit({
      facts,
      nodes,
      requestOrigin: request.headers.get("origin"),
      urlOrigin: new URL(request.url).origin,
    });
    if (!decision.ok) {
      return NextResponse.json(
        { error: decision.reason },
        { status: decision.status }
      );
    }
    const view = frontendViewFromNodes(nodes);
    if (!view) {
      return NextResponse.json(
        { error: "Esta página no tiene formulario." },
        { status: 404 }
      );
    }
    const valores = await leerValores(request, decision.organizationId, view);
    if (!valores.ok) {
      return valores.response;
    }
    const saved = await datosSave(pgDatosRepo, decision.organizationId, {
      collection: view.collection,
      key: valores.key,
      value: valores.value,
    });
    if (!saved.success) {
      return NextResponse.json({ error: saved.error }, { status: 400 });
    }
    if (!view.runOnSubmit) {
      return NextResponse.json({ saved: true, key: valores.key });
    }
    const started = await iniciarCorrida(request, workflowId, valores.value);
    if (!started) {
      return NextResponse.json(
        {
          saved: true,
          key: valores.key,
          started: false,
          error: "Se guardó, pero no se pudo iniciar el workflow.",
        },
        { status: 502 }
      );
    }
    return NextResponse.json({ saved: true, key: valores.key, started: true });
  } catch {
    return NextResponse.json({ error: "No se pudo enviar." }, { status: 503 });
  }
}
