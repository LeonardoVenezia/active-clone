import "server-only";

import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";
import {
  type Publicacion,
  pasoLaClave,
  publicacionPorSlug,
} from "@/lib/recursos/publicacion";
import { decideAccess } from "@/lib/recursos/referencias";

/**
 * Quién puede usar una página publicada, en un solo lugar.
 *
 * Cada ruta de /api/f/<slug>/* llama acá antes de hacer nada: la publicación
 * (no el pedido) decide la empresa, el workflow y la colección.
 */

export async function esMiembro(
  userId: string,
  organizationId: string
): Promise<boolean> {
  const [fila] = await db
    .select({ id: members.id })
    .from(members)
    .where(
      and(
        eq(members.userId, userId),
        eq(members.organizationId, organizationId)
      )
    )
    .limit(1);
  return !!fila;
}

const MENSAJE: Record<string, string> = {
  clave: "Esta página pide una clave para entrar.",
  sesion: "Esta página es sólo para miembros: iniciá sesión.",
  miembro: "Tu cuenta no pertenece a la empresa que publicó esta página.",
  "no-publicada": "Esta página no está publicada.",
};

export type AccesoPublico =
  | { ok: true; publicacion: Publicacion }
  | { ok: false; status: 403 | 404; error: string };

export async function accesoPublico(
  request: Request,
  slug: string
): Promise<AccesoPublico> {
  const publicacion = await publicacionPorSlug(slug);
  if (!publicacion) {
    return { ok: false, status: 404, error: MENSAJE["no-publicada"] };
  }
  const session = await auth.api.getSession({ headers: request.headers });
  const signedIn = !!session?.user && !session.user.isAnonymous;
  const member =
    signedIn && session?.user
      ? await esMiembro(session.user.id, publicacion.organizacionId)
      : false;
  const claveOk =
    publicacion.access === "clave"
      ? await pasoLaClave(publicacion.frontendId, publicacion.passwordHash)
      : false;
  const decision = decideAccess({
    access: publicacion.access,
    published: true,
    signedIn,
    member,
    claveOk,
  });
  if (!decision.ok) {
    return {
      ok: false,
      status: 403,
      error: MENSAJE[decision.pantalla] ?? "No tenés acceso a esta página.",
    };
  }
  return { ok: true, publicacion };
}

/** El pedido viene del mismo origen: los POST de una página publicada lo exigen. */
export function mismoOrigen(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}
