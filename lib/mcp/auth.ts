import "server-only";

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { apiKeys, members, organizations, users } from "@/lib/db/schema";

/**
 * Autenticación de la superficie MCP: una API key de la cuenta (las mismas
 * claves "wfb_" que ya existen en /api/api-keys), y una empresa resuelta por
 * membresía. Nada de la empresa sale del cuerpo de la petición: el cuerpo
 * puede elegir entre las empresas del usuario, nunca una ajena.
 */

export type McpAuth =
  | { ok: true; userId: string; organizationId: string; role: string }
  | { ok: false; status: 401 | 403 | 400; error: string };

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const BEARER_RE = /^Bearer\s+(.+)$/i;

/** Bearer token del header Authorization. */
export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = BEARER_RE.exec(header.trim());
  return match ? match[1].trim() : null;
}

/**
 * Identifica al usuario por la clave y resuelve la empresa: la única del
 * usuario, o la que pida el header X-empresa (id o slug) entre las suyas.
 */
export async function authenticateMcp(request: Request): Promise<McpAuth> {
  const token = bearerToken(request);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Falta la API key (Authorization: Bearer wfb_...).",
    };
  }
  const [key] = await db
    .select({ id: apiKeys.id, userId: apiKeys.userId })
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hashKey(token)))
    .limit(1);
  if (!key) {
    return { ok: false, status: 401, error: "API key inválida." };
  }
  const [user] = await db
    .select({ id: users.id, isAnonymous: users.isAnonymous })
    .from(users)
    .where(eq(users.id, key.userId))
    .limit(1);
  if (!user || user.isAnonymous) {
    return {
      ok: false,
      status: 403,
      error: "La clave no pertenece a una cuenta con empresa.",
    };
  }
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, key.id));
  const memberships = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      role: members.role,
    })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(eq(members.userId, user.id));
  if (memberships.length === 0) {
    return {
      ok: false,
      status: 403,
      error: "La cuenta no pertenece a ninguna empresa.",
    };
  }
  const asked = request.headers.get("x-empresa")?.trim();
  if (!asked) {
    if (memberships.length === 1) {
      return {
        ok: true,
        userId: user.id,
        organizationId: memberships[0].id,
        role: memberships[0].role,
      };
    }
    return {
      ok: false,
      status: 400,
      error: `La cuenta pertenece a varias empresas: mandá el header X-empresa con una de ${memberships.map((m) => m.slug).join(", ")}.`,
    };
  }
  const match = memberships.find((m) => m.id === asked || m.slug === asked);
  if (!match) {
    return { ok: false, status: 403, error: "Esa empresa no es de la cuenta." };
  }
  return {
    ok: true,
    userId: user.id,
    organizationId: match.id,
    role: match.role,
  };
}
