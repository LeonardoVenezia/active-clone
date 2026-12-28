import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { dataBases, frontends } from "@/lib/db/schema";
import { pageSpecFromNodes } from "@/lib/render/published";
import type { PageSpec } from "@/lib/render/spec";
import { baseRefFromConfig, frontendIdFromConfig } from "./referencias";

/**
 * Resolver las referencias nuevas sin romper las viejas.
 *
 * Un nodo Datos puede traer `baseId`; un nodo Frontend, `frontendId`. Si el id
 * está y es de la empresa, manda el id. Si no está (o no es de la empresa), se
 * usa el nombre o la página que el nodo ya tenía guardados: un workflow vivo
 * sigue funcionando sin editarlo.
 */

/** La colección que usa un nodo Datos: por id si lo trae, si no por nombre. */
export async function coleccionDeNodo(
  config: unknown,
  organizationId: string | undefined
): Promise<string | undefined> {
  const ref = baseRefFromConfig(config);
  if (!ref.ok) {
    return;
  }
  if (ref.baseId && organizationId) {
    const [base] = await db
      .select({ collection: dataBases.collection })
      .from(dataBases)
      .where(
        and(
          eq(dataBases.id, ref.baseId),
          eq(dataBases.organizationId, organizationId)
        )
      )
      .limit(1);
    if (base) {
      return base.collection;
    }
  }
  return ref.collection;
}

export type PaginaDeWorkflow = {
  spec: PageSpec;
  /** De dónde salió la página: del frontend referenciado o del propio nodo. */
  origen: "frontend" | "nodo";
};

/**
 * La página de un workflow: la del frontend que referencia su nodo Frontend o,
 * si no hay, la que vive guardada en el nodo (lo de siempre).
 */
export async function paginaDeWorkflow(
  nodes: unknown,
  organizationId: string
): Promise<PaginaDeWorkflow | null> {
  const nodo = Array.isArray(nodes)
    ? (nodes as { data?: { config?: Record<string, unknown> } }[]).find(
        (n) => n?.data?.config?.actionType === "Frontend"
      )
    : undefined;
  const frontendId = frontendIdFromConfig(nodo?.data?.config);
  if (frontendId) {
    const [fila] = await db
      .select({ page: frontends.page })
      .from(frontends)
      .where(
        and(
          eq(frontends.id, frontendId),
          eq(frontends.organizationId, organizationId)
        )
      )
      .limit(1);
    const spec = fila?.page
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
      : null;
    if (spec) {
      return { spec, origen: "frontend" };
    }
  }
  const spec = pageSpecFromNodes(nodes);
  return spec ? { spec, origen: "nodo" } : null;
}
