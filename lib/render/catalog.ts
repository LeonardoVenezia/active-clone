/**
 * json-render: catálogo CERRADO de componentes y acciones de una página.
 *
 * El agente no escribe código ni HTML: escribe una especificación JSON
 * limitada a este catálogo y la plataforma la dibuja (lib/render/resolve.ts y
 * components/render/page-renderer.tsx). El catálogo es el contrato: lo lee el
 * validador (lib/render/spec.ts), el renderer y la herramienta MCP
 * `catalogo_componentes`, así que no hay dos listas que se puedan separar.
 *
 * Módulo puro (sin server-only) para pruebas offline.
 */

export const SPEC_VERSION = 1 as const;

/** Límites bajos y explícitos: una página básica, no un constructor de sitios. */
export const SPEC_LIMITS = {
  maxNodes: 200,
  maxDepth: 6,
  maxText: 2000,
  maxRows: 100,
  maxTableColumns: 8,
  maxActions: 6,
  maxRowActions: 4,
  maxSpecBytes: 200_000,
} as const;

/**
 * Contrato de una propiedad. `tipo` decide cómo se valida y cómo se documenta;
 * no hay otra forma de declarar una propiedad.
 */
export type PropSpec =
  | { tipo: "texto"; max: number; obligatorio?: boolean }
  | { tipo: "opcion"; valores: readonly string[]; porDefecto: string }
  | { tipo: "booleano"; porDefecto: boolean }
  | { tipo: "campo"; obligatorio?: boolean }
  | { tipo: "coleccion"; obligatorio?: boolean }
  | { tipo: "accion"; obligatorio?: boolean }
  | { tipo: "accionesDeFila" }
  | { tipo: "campos"; obligatorio?: boolean }
  | { tipo: "columnas"; obligatorio?: boolean }
  | { tipo: "valorStat"; obligatorio?: boolean };

export type ComponentSpec = {
  tipo: string;
  resumen: string;
  props: Record<string, PropSpec>;
  hijos: "ninguno" | "varios";
  raiz?: boolean;
};

/**
 * Acciones permitidas. Cada una corresponde a una operación que la plataforma
 * ya ejecuta con autorización de servidor; el catálogo no agrega efectos
 * nuevos (nada de HTTP libre, código, correo ni pagos).
 */
export type ActionKind =
  | "ejecutar_workflow"
  | "llamar_workflow"
  | "guardar_registro"
  | "marcar_campo";

export const ACTION_SPECS: Record<
  ActionKind,
  { resumen: string; props: Record<string, PropSpec>; soloEnFila?: boolean }
> = {
  ejecutar_workflow: {
    resumen:
      "Ejecuta el workflow dueño de esta página (el mismo botón Ejecutar del panel). Sin parámetros.",
    props: {},
  },
  llamar_workflow: {
    resumen:
      "Llama al workflow dueño de la página con los valores del formulario como entrada y muestra el resultado que devuelve. La página no hace nada más: el trabajo lo hace el workflow, con sus integraciones y sus credenciales.",
    props: {},
  },
  guardar_registro: {
    resumen:
      "Guarda un registro en una colección de Datos con los valores del formulario de la página. Se usa una sola vez por página, en el componente form.",
    props: {
      coleccion: { tipo: "coleccion", obligatorio: true },
      campoClave: { tipo: "campo" },
    },
  },
  marcar_campo: {
    resumen:
      "Escribe el id de la acción en un campo del registro de la fila (por ejemplo estado=aprobado), sin tocar el resto del registro y sin ejecutar el workflow. Sólo dentro de acciones de fila de una tabla.",
    props: {
      coleccion: { tipo: "coleccion", obligatorio: true },
      campo: { tipo: "campo", obligatorio: true },
    },
    soloEnFila: true,
  },
};

export const COMPONENT_CATALOG: ComponentSpec[] = [
  {
    tipo: "page",
    resumen: "Raíz de la página. Toda especificación empieza y termina acá.",
    props: { subtitulo: { tipo: "texto", max: 240 } },
    hijos: "varios",
    raiz: true,
  },
  {
    tipo: "section",
    resumen: "Bloque con título opcional que agrupa otros componentes.",
    props: { titulo: { tipo: "texto", max: 120 } },
    hijos: "varios",
  },
  {
    tipo: "card",
    resumen:
      "Tarjeta con borde: agrupa componentes bajo un título y una descripción corta.",
    props: {
      titulo: { tipo: "texto", max: 120 },
      descripcion: { tipo: "texto", max: 240 },
    },
    hijos: "varios",
  },
  {
    tipo: "heading",
    resumen: "Título de sección o de bloque.",
    props: {
      texto: { tipo: "texto", max: 160, obligatorio: true },
      nivel: { tipo: "opcion", valores: ["1", "2", "3"], porDefecto: "2" },
    },
    hijos: "ninguno",
  },
  {
    tipo: "text",
    resumen: "Párrafo corto de texto fijo.",
    props: {
      texto: { tipo: "texto", max: 2000, obligatorio: true },
      tenue: { tipo: "booleano", porDefecto: false },
    },
    hijos: "ninguno",
  },
  {
    tipo: "stat",
    resumen:
      "Número o dato destacado. El valor es texto fijo o el conteo de registros de una colección.",
    props: {
      etiqueta: { tipo: "texto", max: 80, obligatorio: true },
      valor: { tipo: "valorStat", obligatorio: true },
    },
    hijos: "ninguno",
  },
  {
    tipo: "badge",
    resumen: "Etiqueta corta de estado.",
    props: {
      texto: { tipo: "texto", max: 40, obligatorio: true },
      tono: {
        tipo: "opcion",
        valores: ["neutro", "exito", "aviso", "error"],
        porDefecto: "neutro",
      },
    },
    hijos: "ninguno",
  },
  {
    tipo: "alert",
    resumen:
      "Aviso destacado con un tono (nota, aviso o error) para una condición o una explicación corta.",
    props: {
      tono: {
        tipo: "opcion",
        valores: ["nota", "aviso", "error"],
        porDefecto: "nota",
      },
      titulo: { tipo: "texto", max: 120 },
      texto: { tipo: "texto", max: 500, obligatorio: true },
    },
    hijos: "ninguno",
  },
  {
    tipo: "divider",
    resumen: "Separador horizontal.",
    props: {},
    hijos: "ninguno",
  },
  {
    tipo: "table",
    resumen:
      "Tabla de una colección de Datos: las columnas que declares y, opcionalmente, botones de acción por fila.",
    props: {
      coleccion: { tipo: "coleccion", obligatorio: true },
      columnas: { tipo: "columnas", obligatorio: true },
      vacio: { tipo: "texto", max: 160 },
      acciones: { tipo: "accionesDeFila" },
    },
    hijos: "ninguno",
  },
  {
    tipo: "list",
    resumen: "Lista de una colección: un título y un detalle por registro.",
    props: {
      coleccion: { tipo: "coleccion", obligatorio: true },
      titulo: { tipo: "campo" },
      detalle: { tipo: "campo" },
      vacio: { tipo: "texto", max: 160 },
    },
    hijos: "ninguno",
  },
  {
    tipo: "form",
    resumen:
      "Formulario. Con guardar_registro usa los campos definidos de la colección; con llamar_workflow declara sus propios campos (campos) y los manda al workflow.",
    props: {
      accion: { tipo: "accion", obligatorio: true },
      titulo: { tipo: "texto", max: 120 },
      etiquetas: { tipo: "columnas" },
      campos: { tipo: "campos" },
    },
    hijos: "ninguno",
  },
  {
    tipo: "button",
    resumen:
      "Botón que dispara una acción declarada (ejecutar el workflow o, dentro de una tabla, marcar un campo).",
    props: {
      accion: { tipo: "accion", obligatorio: true },
      texto: { tipo: "texto", max: 40, obligatorio: true },
      variante: {
        tipo: "opcion",
        valores: ["primario", "secundario"],
        porDefecto: "primario",
      },
    },
    hijos: "ninguno",
  },
];

/** El componente del catálogo con ese tipo, o undefined si no existe. */
export function componentSpec(tipo: string): ComponentSpec | undefined {
  return COMPONENT_CATALOG.find((c) => c.tipo === tipo);
}

/** Tipos válidos, en el orden del catálogo (para mensajes de error y ayuda). */
export const COMPONENT_TYPES: string[] = COMPONENT_CATALOG.map((c) => c.tipo);

/** El catálogo en JSON, tal como lo entrega la herramienta MCP `catalogo_componentes`. */
export function catalogForAgent() {
  return {
    version: SPEC_VERSION,
    limites: SPEC_LIMITS,
    componentes: COMPONENT_CATALOG.map((c) => ({
      tipo: c.tipo,
      resumen: c.resumen,
      props: c.props,
      hijos: c.hijos,
      ...(c.raiz ? { raiz: true } : {}),
    })),
    acciones: Object.entries(ACTION_SPECS).map(([tipo, spec]) => ({
      tipo,
      resumen: spec.resumen,
      props: spec.props,
      ...(spec.soloEnFila ? { soloEnFila: true } : {}),
    })),
  };
}
