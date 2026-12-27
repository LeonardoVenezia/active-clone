import { NextResponse } from "next/server";
import { authenticateMcp } from "@/lib/mcp/auth";
import { handleRpc } from "@/lib/mcp/rpc";
import { mcpContext } from "@/lib/mcp/server";

/**
 * Endpoint MCP (Streamable HTTP, sin sesión) de active-clone.
 *
 * POST con un cuerpo JSON-RPC 2.0. Autenticación: Authorization: Bearer con
 * una API key de la cuenta; la empresa se resuelve por membresía (header
 * X-empresa cuando la cuenta tiene más de una).
 *
 * Sin SSE ni sesiones en v1: cada POST es independiente y la respuesta es JSON.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_000_000;

const rpcError = (status: number, code: number, message: string) =>
  NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } }
  );

export async function POST(request: Request) {
  const auth = await authenticateMcp(request);
  if (!auth.ok) {
    return rpcError(auth.status, -32_001, auth.error);
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return rpcError(413, -32_600, "Pedido demasiado grande.");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return rpcError(400, -32_700, "El cuerpo no es JSON válido.");
  }
  const outcome = await handleRpc(
    body,
    mcpContext({
      userId: auth.userId,
      organizationId: auth.organizationId,
      memberRole: auth.role,
      scopes: auth.scopes,
      projectId: auth.projectId,
    })
  );
  if (outcome.kind === "none") {
    return new NextResponse(null, {
      status: 202,
      headers: { "Cache-Control": "no-store" },
    });
  }
  const payload =
    outcome.kind === "single" ? outcome.response : outcome.responses;
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}

/** v1 es sólo POST: no hay stream que abrir ni sesión que cerrar. */
function methodNotAllowed() {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32_605, message: "Este servidor MCP sólo acepta POST." },
    },
    { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } }
  );
}

export function GET() {
  return methodNotAllowed();
}

export function DELETE() {
  return methodNotAllowed();
}
