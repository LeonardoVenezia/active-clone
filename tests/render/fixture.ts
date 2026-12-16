/** Fixtures compartidos de la página json-render y del workflow que la hospeda. */

export const WORKFLOW_ID = "wf-stock";

/** Página de ejemplo: el caso chico del corte vertical (stock bajo). */
export function stockPage(): Record<string, unknown> {
  return {
    version: 1,
    titulo: "Stock bajo",
    acciones: [
      { id: "ejecutar", tipo: "ejecutar_workflow" },
      {
        id: "guardar_producto",
        tipo: "guardar_registro",
        coleccion: "productos",
        campoClave: "sku",
      },
      {
        id: "reponer",
        tipo: "marcar_campo",
        coleccion: "productos",
        campo: "estado",
      },
      {
        id: "descartar",
        tipo: "marcar_campo",
        coleccion: "productos",
        campo: "estado",
      },
    ],
    raiz: {
      tipo: "page",
      props: { subtitulo: "Productos por debajo del mínimo" },
      hijos: [
        {
          tipo: "stat",
          props: { etiqueta: "Productos", valor: { contar: "productos" } },
        },
        {
          tipo: "table",
          props: {
            coleccion: "productos",
            columnas: [
              { campo: "sku", etiqueta: "SKU" },
              { campo: "stock", etiqueta: "Stock" },
              { campo: "estado", etiqueta: "Estado" },
            ],
            vacio: "Todavía no hay productos.",
            acciones: [
              { accion: "reponer", texto: "Reponer" },
              { accion: "descartar", texto: "Descartar" },
            ],
          },
        },
        {
          tipo: "form",
          props: {
            accion: "guardar_producto",
            titulo: "Agregar producto",
            etiquetas: [
              { campo: "sku", etiqueta: "SKU" },
              { campo: "stock", etiqueta: "Stock" },
              { campo: "estado", etiqueta: "Estado" },
            ],
          },
        },
        {
          tipo: "button",
          props: { accion: "ejecutar", texto: "Revisar stock" },
        },
      ],
    },
  };
}

/** Página que llama al workflow con un payload y muestra el resultado. */
export function workflowCallPage(): Record<string, unknown> {
  return {
    version: 1,
    titulo: "Consultar precio",
    acciones: [{ id: "consultar", tipo: "llamar_workflow" }],
    raiz: {
      tipo: "page",
      props: {
        subtitulo: "La página sólo llama: el trabajo lo hace el workflow",
      },
      hijos: [
        {
          tipo: "form",
          props: {
            accion: "consultar",
            titulo: "Precio de un producto",
            campos: [
              {
                nombre: "sku",
                tipo: "texto",
                etiqueta: "SKU",
                obligatorio: true,
              },
              { nombre: "cantidad", tipo: "numero", etiqueta: "Cantidad" },
            ],
          },
        },
      ],
    },
  };
}

/** Nodos de un workflow con un nodo Frontend (y otro cualquiera antes). */
export function workflowNodes(): Record<string, unknown>[] {
  return [
    {
      id: "inicio",
      type: "custom",
      position: { x: 0, y: 0 },
      data: { label: "Inicio", config: { actionType: "Manual" } },
    },
    {
      id: "panel",
      type: "custom",
      position: { x: 0, y: 120 },
      data: {
        label: "Panel",
        config: {
          actionType: "Frontend",
          collection: "coleccion_vieja",
          title: "Panel",
        },
      },
    },
  ];
}

/** Puerto de workflows en memoria, con el mismo contrato que lib/mcp/server.ts. */
export function fakeWorkflows(
  nodes: Record<string, unknown>[] = workflowNodes()
) {
  const store = new Map<
    string,
    {
      id: string;
      nombre: string;
      nodos: unknown[];
      aristas: unknown[];
      actualizado: string;
    }
  >([
    [
      WORKFLOW_ID,
      {
        id: WORKFLOW_ID,
        nombre: "Stock bajo",
        nodos: nodes,
        aristas: [],
        actualizado: "2026-12-16T18:00:00.000Z",
      },
    ],
  ]);
  const corridas: { workflowId: string; input: Record<string, unknown> }[] = [];
  return {
    store,
    corridas,
    listar: () =>
      Promise.resolve(
        [...store.values()].map((w) => ({
          id: w.id,
          nombre: w.nombre,
          actualizado: w.actualizado,
        }))
      ),
    obtener: (id: string) => {
      const found = store.get(id);
      return Promise.resolve(found ? { ...found } : null);
    },
    ejecutar: (request: {
      workflowId: string;
      input: Record<string, unknown>;
    }) => {
      corridas.push({
        workflowId: request.workflowId,
        input: request.input,
      });
      return Promise.resolve({
        ok: true as const,
        ejecucionId: `exec-${corridas.length}`,
      });
    },
    guardarNodos: (
      id: string,
      nodos: unknown[]
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const found = store.get(id);
      if (!found) {
        return Promise.resolve({
          ok: false as const,
          error: `No existe el workflow "${id}".`,
        });
      }
      store.set(id, { ...found, nodos });
      return Promise.resolve({ ok: true as const });
    },
  };
}
