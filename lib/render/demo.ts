/**
 * Página de ejemplo para mostrar el renderer sin base de datos.
 *
 * Existe para ver en vivo, en un preview, cómo queda una página que armó un
 * agente por MCP: la especificación y los datos son ficticios y viven acá.
 * No se sirve en producción (la ruta lo decide con VERCEL_ENV).
 *
 * Módulo puro (sin server-only) para pruebas offline.
 */

import type { PageData } from "./resolve";

/** La especificación, tal como la publicaría un agente por MCP. */
export function demoPage(): Record<string, unknown> {
  return {
    version: 1,
    titulo: "Reposición de stock",
    acciones: [
      { id: "revisar", tipo: "ejecutar_workflow" },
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
      props: { subtitulo: "Lo que se vendió ayer y hay que reponer hoy" },
      hijos: [
        {
          tipo: "section",
          props: { titulo: "Resumen" },
          hijos: [
            {
              tipo: "stat",
              props: { etiqueta: "Productos", valor: { contar: "productos" } },
            },
            {
              tipo: "stat",
              props: { etiqueta: "Última revisión", valor: "16/12/2026" },
            },
            {
              tipo: "badge",
              props: { texto: "Datos de ejemplo", tono: "aviso" },
            },
            {
              tipo: "text",
              props: {
                texto:
                  "Esta página la armó un agente por MCP: escribió la especificación, la plataforma la dibuja con componentes del catálogo. Los botones están inertes en la vista de ejemplo.",
                tenue: true,
              },
            },
            {
              tipo: "alert",
              props: {
                tono: "aviso",
                titulo: "Un producto se quedó sin stock",
                texto:
                  "Bufanda lana llegó a 0 unidades: la tabla lo marca para reponer hoy.",
              },
            },
          ],
        },
        {
          tipo: "section",
          props: { titulo: "Para reponer" },
          hijos: [
            {
              tipo: "card",
              props: {
                titulo: "Productos por debajo del mínimo",
                descripcion: "Se actualiza cada vez que corre el workflow.",
              },
              hijos: [
                {
                  tipo: "table",
                  props: {
                    coleccion: "productos",
                    columnas: [
                      { campo: "sku", etiqueta: "SKU" },
                      { campo: "producto", etiqueta: "Producto" },
                      { campo: "vendidos", etiqueta: "Vendidos" },
                      { campo: "stock", etiqueta: "Stock" },
                      { campo: "estado", etiqueta: "Estado" },
                    ],
                    vacio: "No hay productos para reponer.",
                    acciones: [
                      { accion: "reponer", texto: "Reponer" },
                      { accion: "descartar", texto: "Descartar" },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          tipo: "section",
          props: { titulo: "Agregar producto a la lista" },
          hijos: [
            {
              tipo: "form",
              props: {
                accion: "guardar_producto",
                titulo: "Nuevo producto",
                etiquetas: [
                  { campo: "sku", etiqueta: "SKU" },
                  { campo: "producto", etiqueta: "Producto" },
                  { campo: "stock", etiqueta: "Stock actual" },
                ],
              },
            },
          ],
        },
        { tipo: "divider" },
        {
          tipo: "button",
          props: { accion: "revisar", texto: "Revisar ventas de ayer" },
        },
      ],
    },
  };
}

/** Datos ficticios que acompañan la página de ejemplo. */
export function demoData(): PageData {
  const productos = [
    {
      sku: "REM-1204",
      producto: "Remera algodón",
      vendidos: 14,
      stock: 2,
      estado: "pendiente",
    },
    {
      sku: "BUF-0088",
      producto: "Bufanda lana",
      vendidos: 9,
      stock: 0,
      estado: "reponer",
    },
    {
      sku: "GOR-3310",
      producto: "Gorro tejido",
      vendidos: 7,
      stock: 1,
      estado: "pendiente",
    },
    {
      sku: "MED-4501",
      producto: "Medias pack x3",
      vendidos: 21,
      stock: 3,
      estado: "pendiente",
    },
  ];
  return {
    productos: {
      coleccion: "productos",
      total: 12,
      campos: [
        { name: "sku", type: "texto", required: true },
        { name: "producto", type: "texto", required: false },
        { name: "stock", type: "numero", required: false },
      ],
      filas: productos.map((producto, i) => ({
        clave: producto.sku,
        valor: producto,
        actualizado: new Date(Date.UTC(2026, 11, 16, 12, i * 5)).toISOString(),
      })),
    },
  };
}
