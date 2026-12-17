/**
 * Un workflow sin disparador no tiene por dónde empezar. La corrida se rechaza
 * con un mensaje claro en vez de guardarse como exitosa sin haber ejecutado
 * nada (el motor no encuentra triggers, no corre ningún nodo y no falla).
 */

type NodeLike = { data?: { type?: string } };

export function hasTriggerNode(nodes: unknown): boolean {
  return (
    Array.isArray(nodes) &&
    nodes.some((node) => (node as NodeLike)?.data?.type === "trigger")
  );
}

export const NO_TRIGGER_ERROR =
  "Este workflow no tiene disparador, así que no hay desde dónde empezar. Agregá el primer paso y volvé a ejecutar. No se ejecutó nada.";
