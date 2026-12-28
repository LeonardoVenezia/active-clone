/**
 * Bases y frontends como recursos: referencias, slugs y modos de acceso.
 *
 * Módulo puro (sin server-only, sin base) para poder probarlo offline. La
 * regla que ordena todo: un nodo puede referenciar un recurso por id (nuevo) o
 * por nombre (como hoy). Si no hay id, se resuelve por nombre y nada cambia
 * para los workflows que ya existen.
 */

/** Clave de la config del nodo Datos/Frontend donde vive la referencia por id. */
export const BASE_ID_KEY = "baseId";
export const FRONTEND_ID_KEY = "frontendId";

/** Mismo formato que usa Datos para el nombre de una colección. */
export const COLLECTION_RE = /^[a-z0-9_]{1,40}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Ids generados por la plataforma: 21 caracteres alfanuméricos. */
const ID_RE = /^[A-Za-z0-9]{8,32}$/;

export type Referencia =
  | { ok: true; baseId?: string; collection?: string }
  | { ok: false; error: string };

/**
 * La referencia a una base que declara la config de un nodo.
 *
 * Acepta `baseId` (nuevo), `collection` (lo de siempre) o los dos, y en ese
 * caso manda el id. Una referencia vacía no es un error de validación: el nodo
 * todavía no eligió nada.
 */
export function baseRefFromConfig(config: unknown): Referencia {
  if (!isRecord(config)) {
    return { ok: true };
  }
  const rawId = config[BASE_ID_KEY];
  const rawCollection = config.collection;
  const baseId =
    typeof rawId === "string" && rawId.trim() ? rawId.trim() : undefined;
  if (baseId && !ID_RE.test(baseId)) {
    return { ok: false, error: "El id de la base no tiene un formato válido." };
  }
  const collection =
    typeof rawCollection === "string" && rawCollection.trim()
      ? rawCollection.trim()
      : undefined;
  if (collection && !COLLECTION_RE.test(collection)) {
    return {
      ok: false,
      error:
        "El nombre de la colección es inválido: sólo minúsculas, números y _ (máximo 40).",
    };
  }
  return {
    ok: true,
    ...(baseId ? { baseId } : {}),
    ...(collection ? { collection } : {}),
  };
}

/** El id del frontend que declara la config de un nodo Frontend, si lo hay. */
export function frontendIdFromConfig(config: unknown): string | undefined {
  if (!isRecord(config)) {
    return;
  }
  const raw = config[FRONTEND_ID_KEY];
  return typeof raw === "string" && raw.trim() && ID_RE.test(raw.trim())
    ? raw.trim()
    : undefined;
}

/**
 * Slug de una URL propia: el nombre en minúsculas, sin acentos ni símbolos, y
 * seis caracteres al azar para que no se pueda adivinar ni chocar.
 */
export function slugFor(name: string, random: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  const suffix = random
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 6);
  return base ? `${base}-${suffix}` : `pagina-${suffix}`;
}

/** Un slug que se puede volver a pegar en el navegador. */
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;

export function isValidSlug(value: unknown): value is string {
  return typeof value === "string" && SLUG_RE.test(value);
}

export const FRONTEND_ACCESS = ["publico", "clave", "miembros"] as const;
export type FrontendAccess = (typeof FRONTEND_ACCESS)[number];

/** El modo de acceso declarado, o el más cerrado si llega cualquier otra cosa. */
export function accessFrom(value: unknown): FrontendAccess {
  return FRONTEND_ACCESS.includes(value as FrontendAccess)
    ? (value as FrontendAccess)
    : "miembros";
}

/** Lo que hace falta para decidir si alguien puede ver una página publicada. */
export type AccessRequest = {
  access: FrontendAccess;
  /** La página está publicada (activa y con slug). */
  published: boolean;
  /** Hay una sesión válida (no anónima). */
  signedIn: boolean;
  /** Quien entra pertenece a la empresa dueña de la página. */
  member: boolean;
  /** Ya pasó la puerta de la clave (cookie válida). */
  claveOk: boolean;
};

export type AccessDecision =
  | { ok: true }
  | {
      ok: false;
      /** Qué pantalla mostrar: pedir clave, pedir sesión, avisar que no es miembro. */
      pantalla: "clave" | "sesion" | "miembro" | "no-publicada";
    };

/**
 * Decisión de acceso a una página publicada. Cerrada por defecto: cualquier
 * caso que no esté explícitamente permitido pide la pantalla correspondiente.
 */
export function decideAccess(req: AccessRequest): AccessDecision {
  if (!req.published) {
    return { ok: false, pantalla: "no-publicada" };
  }
  if (req.access === "publico") {
    return { ok: true };
  }
  if (req.access === "clave") {
    return req.claveOk ? { ok: true } : { ok: false, pantalla: "clave" };
  }
  if (!req.signedIn) {
    return { ok: false, pantalla: "sesion" };
  }
  return req.member ? { ok: true } : { ok: false, pantalla: "miembro" };
}

/**
 * La clave interna de una base nueva a partir de su nombre visible. Sólo
 * minúsculas, números y _, como pide Datos; si ya existe, agrega un número.
 */
export function collectionFromName(name: string, taken: string[] = []): string {
  const base =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) || "base";
  const usadas = new Set(taken);
  if (!usadas.has(base)) {
    return base;
  }
  for (let i = 2; i < 100; i += 1) {
    const candidato = `${base.slice(0, 30)}_${i}`;
    if (!usadas.has(candidato)) {
      return candidato;
    }
  }
  return `${base.slice(0, 28)}_${Date.now().toString(36).slice(-4)}`;
}
