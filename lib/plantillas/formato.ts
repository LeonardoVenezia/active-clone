/**
 * Formato de archivo de plantilla: el mismo objeto sirve para exportar un
 * workflow y para volver a importarlo. Sin conexiones: una plantilla nunca
 * trae tokens ni ids de integraciones, así que se puede compartir.
 */

export const FORMATO_PLANTILLA = "active-clone/plantilla";
export const VERSION_PLANTILLA = 1;

export type NodoPlantilla = {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: {
    label: string;
    type: string;
    description?: string;
    config: Record<string, unknown>;
    status?: string;
  };
};

export type EdgePlantilla = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
};

export type Plantilla = {
  formato: string;
  version: number;
  id: string;
  nombre: string;
  descripcion: string;
  categoria: string;
  requisitos: string[];
  /** Qué hace, en bullets, para la página pública. */
  queHace: string[];
  nodos: NodoPlantilla[];
  edges: EdgePlantilla[];
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Copia la config sin el id de conexión (y sin la marca de importada). */
function configSinConexion(config: unknown): Record<string, unknown> {
  const out: Record<string, unknown> =
    config && typeof config === "object" && !Array.isArray(config)
      ? { ...(config as Record<string, unknown>) }
      : {};
  delete out.integrationId;
  delete out.fromTemplate;
  return out;
}

type NodoEntrada = {
  id?: unknown;
  type?: unknown;
  position?: unknown;
  data?: {
    label?: unknown;
    type?: unknown;
    description?: unknown;
    config?: unknown;
  };
};

type EdgeEntrada = {
  id?: unknown;
  source?: unknown;
  target?: unknown;
  sourceHandle?: unknown;
  targetHandle?: unknown;
};

/** Exporta un workflow al formato de plantilla, sin conexiones ni estado de ejecución. */
export function exportarPlantilla(
  workflow: { nombre: string; descripcion?: string; nodos: unknown[]; edges: unknown[] },
  meta: {
    id: string;
    categoria?: string;
    requisitos?: string[];
    queHace?: string[];
  }
): Plantilla {
  const nodos: NodoPlantilla[] = (workflow.nodos as NodoEntrada[]).map((nodo) => {
    const data = nodo.data ?? {};
    const tipo = typeof nodo.type === "string" ? nodo.type : "action";
    return {
      id: String(nodo.id ?? ""),
      type: tipo,
      position:
        nodo.position && typeof nodo.position === "object"
          ? (nodo.position as { x: number; y: number })
          : { x: 0, y: 0 },
      data: {
        label: typeof data.label === "string" ? data.label : "",
        type: typeof data.type === "string" ? data.type : tipo,
        ...(typeof data.description === "string" ? { description: data.description } : {}),
        config: configSinConexion(data.config),
        status: "idle",
      },
    };
  });

  const edges: EdgePlantilla[] = (workflow.edges as EdgeEntrada[]).map((edge, i) => ({
    id: typeof edge.id === "string" && edge.id ? edge.id : `edge-${i + 1}`,
    source: String(edge.source ?? ""),
    target: String(edge.target ?? ""),
    sourceHandle: typeof edge.sourceHandle === "string" ? edge.sourceHandle : null,
    targetHandle: typeof edge.targetHandle === "string" ? edge.targetHandle : null,
  }));

  return {
    formato: FORMATO_PLANTILLA,
    version: VERSION_PLANTILLA,
    id: meta.id,
    nombre: workflow.nombre,
    descripcion: workflow.descripcion ?? "",
    categoria: meta.categoria ?? "General",
    requisitos: meta.requisitos ?? [],
    queHace: meta.queHace ?? [],
    nodos,
    edges,
  };
}

type Validacion = { ok: true; plantilla: Plantilla } | { ok: false; error: string };

/** Valida un archivo de plantilla antes de crear nada. */
export function validarPlantilla(valor: unknown): Validacion {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) {
    return { ok: false, error: "El archivo no es una plantilla." };
  }
  const p = valor as Record<string, unknown>;

  if (p.formato !== FORMATO_PLANTILLA) {
    return { ok: false, error: `El archivo no es una plantilla de ${FORMATO_PLANTILLA}.` };
  }
  if (p.version !== VERSION_PLANTILLA) {
    return {
      ok: false,
      error: `La versión ${String(p.version)} no se puede importar (esta app lee la ${VERSION_PLANTILLA}).`,
    };
  }
  if (typeof p.id !== "string" || !SLUG.test(p.id)) {
    return { ok: false, error: "La plantilla necesita un id en minúsculas con guiones." };
  }
  if (typeof p.nombre !== "string" || p.nombre.trim() === "") {
    return { ok: false, error: "La plantilla necesita un nombre." };
  }
  if (!Array.isArray(p.nodos) || !Array.isArray(p.edges)) {
    return { ok: false, error: "La plantilla necesita nodos y conexiones." };
  }

  const nodos = p.nodos as NodoEntrada[];
  if (nodos.length < 2) {
    return { ok: false, error: "La plantilla necesita un disparador y al menos un paso." };
  }

  const ids = new Set<string>();
  let disparadores = 0;
  for (const nodo of nodos) {
    if (typeof nodo.id !== "string" || nodo.id === "") {
      return { ok: false, error: "Hay un paso sin id." };
    }
    if (ids.has(nodo.id)) {
      return { ok: false, error: `El paso ${nodo.id} está repetido.` };
    }
    ids.add(nodo.id);
    if (nodo.type !== "trigger" && nodo.type !== "action") {
      return { ok: false, error: `El paso ${nodo.id} tiene un tipo desconocido.` };
    }
    if (nodo.type === "trigger") {
      disparadores += 1;
    }
    const data = nodo.data;
    if (!data || typeof data !== "object") {
      return { ok: false, error: `El paso ${nodo.id} no tiene datos.` };
    }
    if (data.config !== undefined && (typeof data.config !== "object" || data.config === null || Array.isArray(data.config))) {
      return { ok: false, error: `La configuración del paso ${nodo.id} no es válida.` };
    }
    if (nodo.type === "action" && typeof data.config !== "object") {
      return { ok: false, error: `El paso ${nodo.id} no tiene configuración.` };
    }
    const config = (data.config ?? {}) as Record<string, unknown>;
    if (typeof config.integrationId === "string") {
      return {
        ok: false,
        error: "La plantilla trae una conexión guardada: una plantilla nunca incluye cuentas ni tokens.",
      };
    }
    if (nodo.type === "action" && typeof config.actionType !== "string") {
      return { ok: false, error: `El paso ${nodo.id} no dice qué acción ejecuta.` };
    }
  }

  if (disparadores !== 1) {
    return { ok: false, error: "La plantilla necesita exactamente un disparador." };
  }

  for (const edge of p.edges as EdgeEntrada[]) {
    if (typeof edge.source !== "string" || typeof edge.target !== "string") {
      return { ok: false, error: "Hay una conexión sin origen o sin destino." };
    }
    if (!ids.has(edge.source) || !ids.has(edge.target)) {
      return { ok: false, error: "Hay una conexión que apunta a un paso que no existe." };
    }
    if (edge.source === edge.target) {
      return { ok: false, error: "Hay una conexión de un paso consigo mismo." };
    }
  }

  const plantilla = exportarPlantilla(
    {
      nombre: p.nombre,
      descripcion: typeof p.descripcion === "string" ? p.descripcion : "",
      nodos: p.nodos,
      edges: p.edges,
    },
    {
      id: p.id,
      categoria: typeof p.categoria === "string" ? p.categoria : "General",
      requisitos: Array.isArray(p.requisitos) ? p.requisitos.filter((r): r is string => typeof r === "string") : [],
      queHace: Array.isArray(p.queHace) ? p.queHace.filter((r): r is string => typeof r === "string") : [],
    }
  );

  return { ok: true, plantilla };
}

/**
 * Convierte la plantilla en nodos y conexiones listos para guardar.
 * Los ids de los pasos se conservan a propósito: las configuraciones se
 * referencian entre sí por id (`{{@paso:Etiqueta.campo}}`) y regenerarlos
 * rompería el flujo.
 */
export function plantillaAWorkflow(plantilla: Plantilla): {
  nodos: NodoPlantilla[];
  edges: EdgePlantilla[];
} {
  return {
    nodos: plantilla.nodos.map((nodo) => ({
      ...nodo,
      position: { ...nodo.position },
      data: { ...nodo.data, config: configSinConexion(nodo.data.config), status: "idle" },
    })),
    edges: plantilla.edges.map((edge) => ({ ...edge })),
  };
}

/** Cantidad de pasos que no son el disparador. */
export function contarPasos(plantilla: Plantilla): number {
  return plantilla.nodos.filter((n) => n.type !== "trigger").length;
}
