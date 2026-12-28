import "server-only";

import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { frontends, organizations, workflows } from "@/lib/db/schema";
import { accessFrom, type FrontendAccess } from "@/lib/recursos/referencias";
import { pageSpecFromNodes } from "@/lib/render/published";
import type { PageSpec } from "@/lib/render/spec";

/**
 * Publicación de un frontend: la fila, la clave de acceso y la cookie que
 * recuerda que alguien ya la pasó.
 *
 * La autorización de una página publicada sale SÓLO de acá: el slug de la URL
 * identifica la publicación, y nada del navegador elige la empresa, el
 * workflow ni la colección.
 */

export type Publicacion = {
  frontendId: string;
  nombre: string;
  organizacionId: string;
  organizacion: string;
  workflowId: string;
  slug: string;
  access: FrontendAccess;
  passwordHash: string | null;
  nodes: unknown;
  edges: unknown;
  spec: PageSpec | null;
  publishedVersionId: string | null;
};

/** La publicación activa con ese slug, o null. */
export async function publicacionPorSlug(
  slug: string
): Promise<Publicacion | null> {
  const [fila] = await db
    .select({
      frontendId: frontends.id,
      nombre: frontends.name,
      organizacionId: frontends.organizationId,
      access: frontends.access,
      passwordHash: frontends.passwordHash,
      slug: frontends.slug,
      active: frontends.active,
      workflowId: frontends.workflowId,
      page: frontends.page,
      organizacion: organizations.name,
      nodes: workflows.nodes,
      edges: workflows.edges,
      publishedVersionId: workflows.publishedVersionId,
    })
    .from(frontends)
    .innerJoin(organizations, eq(organizations.id, frontends.organizationId))
    .leftJoin(workflows, eq(workflows.id, frontends.workflowId))
    .where(and(eq(frontends.slug, slug), eq(frontends.active, true)))
    .limit(1);
  if (!(fila && fila.workflowId)) {
    return null;
  }
  // La página publicada es la del frontend; si todavía no tiene una propia,
  // vale la que vive en el nodo Frontend del workflow (compatibilidad).
  const spec = fila.page
    ? pageSpecFromNodes([
        {
          data: {
            config: {
              actionType: "Frontend",
              renderSpec: JSON.stringify(fila.page),
            },
          },
        },
      ])
    : pageSpecFromNodes(fila.nodes);
  return {
    frontendId: fila.frontendId,
    nombre: fila.nombre,
    organizacionId: fila.organizacionId,
    organizacion: fila.organizacion,
    workflowId: fila.workflowId,
    slug: fila.slug ?? "",
    access: accessFrom(fila.access),
    passwordHash: fila.passwordHash,
    nodes: fila.nodes,
    edges: fila.edges,
    spec,
    publishedVersionId: fila.publishedVersionId,
  };
}

const SCRYPT_KEYLEN = 32;

/** Guarda la clave como hash (nunca la clave). Formato: sal:hash en hex. */
export function hashClave(clave: string): string {
  const sal = randomBytes(16).toString("hex");
  const hash = scryptSync(clave, sal, SCRYPT_KEYLEN).toString("hex");
  return `${sal}:${hash}`;
}

/** Compara la clave con el hash guardado sin filtrar tiempos. */
export function claveCorrecta(clave: string, guardado: string | null): boolean {
  if (!guardado) {
    return false;
  }
  const [sal, hash] = guardado.split(":");
  if (!(sal && hash)) {
    return false;
  }
  const esperado = Buffer.from(hash, "hex");
  const recibido = scryptSync(clave, sal, esperado.length);
  return (
    esperado.length === recibido.length && timingSafeEqual(esperado, recibido)
  );
}

const COOKIE_PREFIX = "ac_pub_";

/** Nombre de la cookie de una publicación. */
export function cookieDeAcceso(frontendId: string): string {
  return `${COOKIE_PREFIX}${frontendId.slice(0, 16)}`;
}

const secreto = () =>
  process.env.BETTER_AUTH_SECRET ?? process.env.AUTH_SECRET ?? "";

/**
 * Firma de la cookie: incluye el hash de la clave, así que cambiar la clave
 * invalida las cookies viejas sin tocar la base.
 */
function firma(frontendId: string, passwordHash: string): string {
  return createHmac("sha256", secreto())
    .update(`${frontendId}:${passwordHash}`)
    .digest("base64url");
}

/** La cookie que se le da a quien pasó la clave, válida 7 días. */
export function cookieParaPublicacion(
  frontendId: string,
  passwordHash: string
): { name: string; value: string; maxAge: number } {
  return {
    name: cookieDeAcceso(frontendId),
    value: firma(frontendId, passwordHash),
    maxAge: 60 * 60 * 24 * 7,
  };
}

/** Si la cookie de quien pide coincide con la publicación actual. */
export async function pasoLaClave(
  frontendId: string,
  passwordHash: string | null
): Promise<boolean> {
  if (!passwordHash) {
    return false;
  }
  const jar = await cookies();
  const actual = jar.get(cookieDeAcceso(frontendId))?.value;
  if (!actual) {
    return false;
  }
  const esperada = firma(frontendId, passwordHash);
  return (
    actual.length === esperada.length &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(esperada))
  );
}

/** El secreto está configurado: sin él no se puede firmar ni verificar. */
export function haySecreto(): boolean {
  return secreto().length > 0;
}
