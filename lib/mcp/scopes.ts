/**
 * Alcances de una clave de agente, por proyecto.
 *
 * Una clave no da "todo": da una lista corta de cosas. Los alcances se eligen
 * al emitirla y no pueden superar el rol de quien la emite: una clave de
 * operador no puede hacer cosas de dueño.
 *
 * Módulo puro: se prueba offline y lo usan tanto el servidor MCP como la
 * pantalla de configuración.
 */

import { explicar } from "./errors";
import type { McpToolResult } from "./tools";

export const ALCANCES = [
  "workflows:leer",
  "workflows:escribir",
  "corridas:ejecutar",
  "datos:leer",
  "datos:escribir",
  "pagina:escribir",
] as const;

export type Alcance = (typeof ALCANCES)[number];

/** Texto para la pantalla de configuración: qué habilita cada uno. */
export const ALCANCE_ETIQUETA: Record<Alcance, string> = {
  "workflows:leer": "Ver workflows y su historial",
  "workflows:escribir": "Crear y editar workflows (siempre como borrador)",
  "corridas:ejecutar": "Ejecutar workflows sin pasos de pago ni de integración",
  "datos:leer": "Leer registros de Datos",
  "datos:escribir": "Guardar y borrar registros de Datos",
  "pagina:escribir": "Publicar la página de un workflow",
};

/**
 * Lo que lleva una clave nueva si nadie elige: todo menos ejecutar. Es el
 * default de Leo (24-dic): "todo permitido menos plata".
 */
export const ALCANCES_POR_DEFECTO: Alcance[] = [
  "workflows:leer",
  "workflows:escribir",
  "datos:leer",
  "datos:escribir",
  "pagina:escribir",
];

/** Hasta dónde llega cada rol del proyecto. */
const POR_ROL: Record<string, Alcance[]> = {
  owner: [...ALCANCES],
  admin: [...ALCANCES],
  manager: [
    "workflows:leer",
    "workflows:escribir",
    "corridas:ejecutar",
    "datos:leer",
    "datos:escribir",
    "pagina:escribir",
  ],
  operador: ["workflows:leer", "corridas:ejecutar", "datos:leer"],
  member: ["workflows:leer", "corridas:ejecutar", "datos:leer"],
  worker: ["workflows:leer", "corridas:ejecutar", "datos:leer"],
};

export function alcancesDelRol(rol: string): Alcance[] {
  return POR_ROL[rol] ?? POR_ROL.member;
}

/** Los pedidos que el rol permite, sin inventar alcances que no existen. */
export function alcancesPermitidos(rol: string, pedidos: string[]): Alcance[] {
  const tope = new Set(alcancesDelRol(rol));
  return ALCANCES.filter(
    (a) => pedidos.includes(a) && tope.has(a)
  ) as Alcance[];
}

export function esAlcance(v: unknown): v is Alcance {
  return typeof v === "string" && (ALCANCES as readonly string[]).includes(v);
}

/** Lo que la clave puede hacer, ya resuelto. */
export type Permisos = { alcances: readonly string[] };

export const tieneAlcance = (
  permisos: Permisos | undefined,
  alcance: Alcance
): boolean => Boolean(permisos?.alcances.includes(alcance));

/** Error que enseña cuando falta un alcance. */
export function faltaAlcance(alcance: Alcance): McpToolResult {
  return explicar({
    error: `Esta clave no tiene el alcance ${alcance}, así que no puedo hacer esa operación.`,
    comoSeguir:
      "El resto de las herramientas sigue funcionando. Si necesitás esta, pedí una clave con ese alcance o que te lo agreguen.",
    quienPuede:
      "El dueño o un admin del proyecto cambia los alcances de la clave.",
    donde: "En la app, Configuración, Claves de agente, la clave, Alcances.",
  });
}
