/**
 * json-render: datos que necesita una página publicada.
 *
 * Trae SÓLO las colecciones que la especificación nombra, con tope de filas y
 * de tamaño, y arma el plan resuelto. El repositorio y la organización se
 * inyectan: el id de organización nunca sale de la especificación ni del
 * pedido, lo resuelve el servidor (igual que lib/datos/core.ts).
 *
 * Módulo puro respecto de la red y la base (repo inyectado) para pruebas offline.
 */

import { type DatosRepo, datosGetFields, datosList } from "../datos/core";
import { SPEC_LIMITS } from "./catalog";
import { type PageData, type ResolvedPage, resolvePage } from "./resolve";
import { type PageSpec, specCollections } from "./spec";

/** Datos de las colecciones que la página usa. */
export async function collectPageData(
  repo: DatosRepo,
  orgId: string,
  spec: PageSpec,
  enabled?: boolean
): Promise<PageData> {
  const data: PageData = {};
  for (const coleccion of specCollections(spec)) {
    const listed = await datosList(
      repo,
      orgId,
      { collection: coleccion, limit: SPEC_LIMITS.maxRows },
      enabled
    );
    const campos = await datosGetFields(repo, orgId, coleccion);
    const total = await repo.count(orgId, coleccion);
    data[coleccion] = {
      coleccion,
      filas: listed.success
        ? listed.records.map((r) => ({
            clave: r.key,
            valor: r.value,
            actualizado: r.updatedAt,
          }))
        : [],
      campos,
      total,
    };
  }
  return data;
}

/** Plan resuelto de una página publicada: lo que se dibuja. */
export async function resolvePublishedPage(
  repo: DatosRepo,
  orgId: string,
  spec: PageSpec,
  enabled?: boolean
): Promise<ResolvedPage> {
  return resolvePage(spec, await collectPageData(repo, orgId, spec, enabled));
}
