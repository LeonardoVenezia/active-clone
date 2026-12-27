import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiKeys, members, organizations } from "@/lib/db/schema";
import {
  ALCANCES_POR_DEFECTO,
  alcancesPermitidos,
  esAlcance,
} from "@/lib/mcp/scopes";

// Generate a secure API key
function generateApiKey(): { key: string; hash: string; prefix: string } {
  const randomPart = randomBytes(24).toString("base64url");
  const key = `wfb_${randomPart}`;
  const hash = createHash("sha256").update(key).digest("hex");
  const prefix = key.slice(0, 11); // "wfb_" + first 7 chars
  return { key, hash, prefix };
}

// GET - List all API keys for the current user
// Con ?con=proyectos devuelve los proyectos donde la persona puede emitir claves.
export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const pedido = new URL(request.url).searchParams.get("con");
    if (pedido === "proyectos") {
      const filas = await db
        .select({
          id: organizations.id,
          nombre: organizations.name,
          rol: members.role,
        })
        .from(members)
        .innerJoin(organizations, eq(organizations.id, members.organizationId))
        .where(eq(members.userId, session.user.id));
      return NextResponse.json(
        filas
          .filter((f) => f.rol === "owner" || f.rol === "admin")
          .map((f) => ({ id: f.id, nombre: f.nombre, rol: f.rol }))
      );
    }

    const keys = await db.query.apiKeys.findMany({
      where: eq(apiKeys.userId, session.user.id),
      columns: {
        id: true,
        name: true,
        keyPrefix: true,
        organizationId: true,
        scopes: true,
        expiresAt: true,
        createdAt: true,
        lastUsedAt: true,
      },
      orderBy: (table, { desc }) => [desc(table.createdAt)],
    });

    return NextResponse.json(keys);
  } catch (error) {
    console.error("Failed to list API keys:", error);
    return NextResponse.json(
      { error: "Failed to list API keys" },
      { status: 500 }
    );
  }
}

/** Proyecto, alcances y vencimiento de una clave; o la respuesta de rechazo. */
async function resolverClaveDeProyecto(
  body: Record<string, unknown>,
  userId: string
): Promise<
  | { error: NextResponse }
  | { organizationId: string | null; scopes: string[]; expiresAt: Date | null }
> {
  const organizationId =
    typeof body.organizationId === "string" && body.organizationId.trim()
      ? body.organizationId.trim()
      : null;
  if (!organizationId) {
    return { organizationId: null, scopes: [], expiresAt: null };
  }
  const [membresia] = await db
    .select({ role: members.role })
    .from(members)
    .where(
      and(
        eq(members.organizationId, organizationId),
        eq(members.userId, userId)
      )
    )
    .limit(1);
  if (!membresia) {
    return {
      error: NextResponse.json(
        {
          error:
            "Ese proyecto no es tuyo. Las claves de un proyecto las emite el dueño o un admin del proyecto.",
        },
        { status: 403 }
      ),
    };
  }
  if (membresia.role !== "owner" && membresia.role !== "admin") {
    return {
      error: NextResponse.json(
        {
          error:
            "Solo el dueño o un admin del proyecto pueden emitir claves. Pedísela a quien administra el proyecto.",
        },
        { status: 403 }
      ),
    };
  }
  const pedidos = Array.isArray(body.scopes)
    ? body.scopes.filter((s: unknown) => esAlcance(s))
    : ALCANCES_POR_DEFECTO;
  const dias = Number(body.expiresInDays);
  const expiresAt =
    Number.isInteger(dias) && dias > 0 && dias <= 365
      ? new Date(Date.now() + dias * 24 * 60 * 60 * 1000)
      : null;
  return {
    organizationId,
    scopes: alcancesPermitidos(membresia.role, pedidos),
    expiresAt,
  };
}

// POST - Create a new API key
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check if user is anonymous
    const isAnonymous =
      session.user.name === "Anonymous" ||
      session.user.email?.startsWith("temp-");

    if (isAnonymous) {
      return NextResponse.json(
        { error: "Anonymous users cannot create API keys" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const name = body.name || null;

    // Clave de proyecto: proyecto, alcances y vencimiento se eligen acá. Sin
    // proyecto, la clave sigue siendo de la cuenta, como en la v1.
    const clave = await resolverClaveDeProyecto(body, session.user.id);
    if ("error" in clave) {
      return clave.error;
    }
    const { organizationId, scopes, expiresAt } = clave;

    // Generate new API key
    const { key, hash, prefix } = generateApiKey();

    // Save to database
    const [newKey] = await db
      .insert(apiKeys)
      .values({
        userId: session.user.id,
        name,
        keyHash: hash,
        keyPrefix: prefix,
        organizationId,
        scopes,
        expiresAt,
        createdByUserId: session.user.id,
      })
      .returning({
        id: apiKeys.id,
        name: apiKeys.name,
        keyPrefix: apiKeys.keyPrefix,
        organizationId: apiKeys.organizationId,
        scopes: apiKeys.scopes,
        expiresAt: apiKeys.expiresAt,
        createdAt: apiKeys.createdAt,
      });

    // Return the full key only on creation (won't be shown again)
    return NextResponse.json({
      ...newKey,
      key, // Full key - only returned once!
    });
  } catch (error) {
    console.error("Failed to create API key:", error);
    return NextResponse.json(
      { error: "Failed to create API key" },
      { status: 500 }
    );
  }
}
