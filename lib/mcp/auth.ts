import "server-only";

import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { apiKeys, members, organizations, users } from "@/lib/db/schema";

/**
 * Autenticación de la superficie MCP.
 *
 * Dos generaciones de claves conviven:
 * - Clave de proyecto (desde 24-dic): trae proyecto, alcances y vencimiento.
 *   El proyecto sale de la clave, nunca del cuerpo del pedido.
 * - Clave vieja de la cuenta: sin proyecto ni alcances. El proyecto se resuelve
 *   por membresía (header X-empresa cuando hay más de uno) y los alcances son
 *   todos menos lo que bloquea la regla de plata.
 *
 * En los dos casos se verifica que la persona siga siendo miembro del proyecto:
 * revocar la membresía también apaga sus claves.
 */

export type McpAuth =
  | {
      ok: true;
      userId: string;
      organizationId: string;
      role: string;
      /** Vacío = clave vieja: valen todos los alcances. */
      scopes: string[];
      keyId: string;
    }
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

const vencida = (fecha: Date): string =>
  `La clave venció el ${fecha.toISOString().slice(0, 10)}, así que ya no entra. ` +
  "La renueva el dueño o un admin del proyecto en la app, Configuración, Claves de agente: " +
  "crea una nueva y borra la vencida.";

/**
 * Identifica al usuario por la clave y resuelve el proyecto.
 */
export async function authenticateMcp(request: Request): Promise<McpAuth> {
  const token = bearerToken(request);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error:
        "Falta la API key. Mandá el header Authorization: Bearer wfb_... con una clave de la app (menú del usuario, API Keys).",
    };
  }
  const [key] = await db
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
      organizationId: apiKeys.organizationId,
      scopes: apiKeys.scopes,
      expiresAt: apiKeys.expiresAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hashKey(token)))
    .limit(1);
  if (!key) {
    return {
      ok: false,
      status: 401,
      error:
        "API key inválida. Puede haberse borrado o estar mal copiada: creá una nueva en la app, menú del usuario, API Keys.",
    };
  }
  if (key.expiresAt && key.expiresAt.getTime() <= Date.now()) {
    return { ok: false, status: 401, error: vencida(key.expiresAt) };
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
      error:
        "La clave no pertenece a una cuenta con proyecto. Entrá a la app con una cuenta real y emití la clave desde ahí.",
    };
  }
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, key.id));

  const scopes = Array.isArray(key.scopes) ? key.scopes : [];

  // Clave de proyecto: el proyecto está en la clave y no se elige por header.
  if (key.organizationId) {
    const [soy] = await db
      .select({ role: members.role })
      .from(members)
      .where(
        and(
          eq(members.organizationId, key.organizationId),
          eq(members.userId, user.id)
        )
      )
      .limit(1);
    if (!soy) {
      return {
        ok: false,
        status: 403,
        error:
          "La clave es de un proyecto del que ya no sos miembro. Pedile al dueño del proyecto una clave nueva o que te vuelva a invitar.",
      };
    }
    return {
      ok: true,
      userId: user.id,
      organizationId: key.organizationId,
      role: soy.role,
      scopes,
      keyId: key.id,
    };
  }

  // Clave vieja de la cuenta: proyecto por membresía, como en la v1.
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
      error:
        "La cuenta no pertenece a ningún proyecto. Creá uno en la app o pedile al dueño que te invite.",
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
        scopes,
        keyId: key.id,
      };
    }
    return {
      ok: false,
      status: 400,
      error: `La cuenta pertenece a varios proyectos: mandá el header X-empresa con uno de ${memberships.map((m) => m.slug).join(", ")}.`,
    };
  }
  const match = memberships.find((m) => m.id === asked || m.slug === asked);
  if (!match) {
    return {
      ok: false,
      status: 403,
      error:
        "Ese proyecto no es de la cuenta. Revisá el slug en la app, o sacá el header X-empresa si tenés uno solo.",
    };
  }
  return {
    ok: true,
    userId: user.id,
    organizationId: match.id,
    role: match.role,
    scopes,
    keyId: key.id,
  };
}
