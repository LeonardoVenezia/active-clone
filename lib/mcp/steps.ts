/**
 * Catálogo y validación de pasos para la superficie MCP.
 *
 * Un agente que escribe a ciegas no puede adivinar qué actionTypes existen ni
 * qué operaciones acepta cada uno. Este módulo es la única fuente de verdad
 * para dos cosas:
 *
 *  - `PASOS_CATALOGO`: lo que se publica en la herramienta `pasos_catalogo`,
 *    con las operaciones, sus parámetros, los tipos y qué devuelve cada paso.
 *  - `validarPasos`: lo que corre en `workflow_crear` y `workflow_editar`
 *    antes de guardar, del lado del servidor. El editor web valida lo mismo en
 *    el cliente; si acá no se valida, un agente recibe un OK falso y se entera
 *    recién cuando corre el workflow.
 *
 * Regla: lo que se puede verificar acá es error; lo que no, es advertencia.
 * Nunca al revés: un paso que no se pudo revisar no se anuncia como listo.
 *
 * Módulo puro: no toca la base ni el editor.
 */

import { devolucionEnTexto, PASOS_PROYECTO } from "../steps/contrato";

const RE_ES_NUMERO = /^-?\d+(\.\d+)?$/;
const RE_REFERENCIA = /\{\{@[^}]+\}\}/;
const RE_NUMERO_TEXTO = /^\s*-?\d+(\.\d+)?\s*$/;

export type TipoParametro =
  | "texto"
  | "numero"
  | "booleano"
  | "objeto"
  | "lista"
  | "cualquiera";

export type ParametroPaso = {
  nombre: string;
  tipo: TipoParametro;
  obligatorio?: boolean;
  detalle: string;
};

export type OperacionPaso = {
  id: string;
  nombre: string;
  detalle: string;
  parametros: ParametroPaso[];
  devuelve: string;
};

export type PasoCatalogo = {
  actionType: string;
  nombre: string;
  detalle: string;
  /** Un paso con operaciones elige una; los parámetros dependen de cuál. */
  operaciones?: OperacionPaso[];
  /** Parámetros del paso cuando no tiene operaciones. */
  parametros?: ParametroPaso[];
  devuelve: string;
  /** Si un agente puede correrlo, o sólo armarlo. */
  correAgente: boolean;
  /** Qué no se puede validar desde acá y hay que mirar en el editor. */
  revisarEnEditor?: string;
};

const COLECCION: ParametroPaso = {
  nombre: "collection",
  tipo: "texto",
  obligatorio: true,
  detalle: 'Nombre de la colección de Datos, por ejemplo "productos".',
};

const CLAVE: ParametroPaso = {
  nombre: "key",
  tipo: "texto",
  obligatorio: true,
  detalle: "Clave del registro dentro de la colección.",
};

const VALOR: ParametroPaso = {
  nombre: "value",
  tipo: "cualquiera",
  obligatorio: true,
  detalle:
    "El registro completo. Si la colección tiene campos definidos, se valida contra ellos al guardar.",
};

const OPERACIONES_DATOS: OperacionPaso[] = [
  {
    id: "save",
    nombre: "Guardar (crea o reemplaza)",
    detalle: "Escribe el registro con esa clave, pisa lo que hubiera.",
    parametros: [COLECCION, CLAVE, VALOR],
    devuelve: "record: el registro guardado.",
  },
  {
    id: "saveIfAbsent",
    nombre: "Guardar si no existe",
    detalle:
      "Crea el registro sólo si la clave está libre; si ya existe, no lo toca. Sirve para no duplicar en un reintento.",
    parametros: [COLECCION, CLAVE, VALOR],
    devuelve: "creado (booleano) y record.",
  },
  {
    id: "updateIfMatches",
    nombre: "Actualizar si coincide",
    detalle:
      "Reemplaza el registro sólo si su valor actual es igual a `expected`. Si no coincide, no cambia nada y lo dice.",
    parametros: [
      COLECCION,
      CLAVE,
      {
        nombre: "expected",
        tipo: "cualquiera",
        obligatorio: true,
        detalle: "El valor que esperás encontrar. Se compara entero.",
      },
      VALOR,
    ],
    devuelve: "actualizado (booleano), motivo cuando no actualizó, y record.",
  },
  {
    id: "add",
    nombre: "Sumar a un número",
    detalle:
      "Suma `amount` al campo `field` del registro. Para restar se suma un número negativo: no existe una operación de resta.",
    parametros: [
      COLECCION,
      CLAVE,
      {
        nombre: "field",
        tipo: "texto",
        obligatorio: true,
        detalle: 'Nombre del campo numérico, por ejemplo "stock".',
      },
      {
        nombre: "amount",
        tipo: "numero",
        obligatorio: true,
        detalle: "Cuánto sumar. Negativo para restar.",
      },
      {
        nombre: "startAtZero",
        tipo: "booleano",
        detalle: "Si el campo no existe, arranca en 0 en vez de fallar.",
      },
      {
        nombre: "min",
        tipo: "numero",
        detalle: "Piso: si el resultado baja de acá, no aplica.",
      },
      {
        nombre: "max",
        tipo: "numero",
        detalle: "Techo: si el resultado pasa de acá, no aplica.",
      },
    ],
    devuelve:
      "aplicado (booleano), valor resultante, motivo cuando no aplicó, y record.",
  },
  {
    id: "applyTogether",
    nombre: "Varias operaciones juntas",
    detalle:
      "Aplica una lista de operaciones o ninguna: si una falla, no se aplica ninguna. Es la forma de guardar un pedido y descontar stock sin que quede a medias.",
    parametros: [
      {
        nombre: "operations",
        tipo: "lista",
        obligatorio: true,
        detalle:
          'Lista de operaciones, cada una con "collection" y "operation" (save, saveIfAbsent, updateIfMatches, add, read, list), más los parámetros de esa operación.',
      },
    ],
    devuelve:
      "estado (aplicado o rechazado), operacion que falló, motivo, y los registros tocados.",
  },
  {
    id: "read",
    nombre: "Leer un registro",
    detalle: "Devuelve un registro por clave.",
    parametros: [COLECCION, CLAVE],
    devuelve: "found (booleano) y record.",
  },
  {
    id: "list",
    nombre: "Listar registros",
    detalle:
      "Devuelve los registros de la colección, del más nuevo al más viejo.",
    parametros: [
      COLECCION,
      {
        nombre: "limit",
        tipo: "numero",
        detalle: "Cuántos traer como máximo.",
      },
    ],
    devuelve: "records y count.",
  },
  {
    id: "fields",
    nombre: "Definir campos de la colección",
    detalle:
      "Define los campos tipados de la colección. Sólo lo puede hacer el dueño o un admin del proyecto.",
    parametros: [
      COLECCION,
      {
        nombre: "fields",
        tipo: "lista",
        obligatorio: true,
        detalle: 'Campos como "nombre:texto:obligatorio", separados por coma.',
      },
    ],
    devuelve: "fields definidos.",
  },
];

export const PASOS_CATALOGO: PasoCatalogo[] = [
  {
    actionType: "Datos",
    nombre: "Datos",
    detalle:
      "Lee y escribe registros de las colecciones del proyecto. El proyecto sale de la clave, no del paso: no se puede elegir desde el nodo.",
    operaciones: OPERACIONES_DATOS,
    devuelve: "Lo que devuelve cada operación, en `steps.<id>.<campo>`.",
    correAgente: true,
  },
  {
    actionType: "Fórmula",
    nombre: "Fórmula",
    detalle:
      "Evalúa una expresión JSONata sobre la entrada del paso y devuelve el resultado.",
    parametros: [
      {
        nombre: "expression",
        tipo: "texto",
        obligatorio: true,
        detalle:
          'Expresión JSONata, por ejemplo "$sum(items.(precio * cantidad))".',
      },
      {
        nombre: "input",
        tipo: "cualquiera",
        detalle:
          "Datos de entrada de la expresión. Si falta, usa la salida del paso anterior.",
      },
    ],
    devuelve: "result: lo que devuelve la expresión.",
    correAgente: true,
    revisarEnEditor: "que la expresión sea válida se revisa en el editor.",
  },
  {
    actionType: "Condition",
    nombre: "Condición",
    detalle:
      "Corta el flujo según una condición: sigue por el lado que se cumple.",
    parametros: [
      {
        nombre: "condition",
        tipo: "texto",
        obligatorio: true,
        detalle:
          'La expresión booleana, por ejemplo "{{@d:Guardar.record.value.stock}} > 0". Es el único campo que lee el motor; "expression" se acepta como alias.',
      },
    ],
    devuelve: "condition: verdadero o falso (y el resultado de la expresión).",
    correAgente: true,
    revisarEnEditor: "que la expresión sea válida se revisa en el editor.",
  },
  {
    actionType: "Delay",
    nombre: "Espera",
    detalle: "Espera un tiempo antes de seguir.",
    parametros: [
      {
        nombre: "durationMinutes",
        tipo: "cualquiera",
        detalle:
          "Cuántos minutos esperar. Se usa uno de los dos: minutos o segundos.",
      },
      {
        nombre: "durationSeconds",
        tipo: "cualquiera",
        detalle:
          "Cuántos segundos esperar. Se usa uno de los dos: minutos o segundos.",
      },
    ],
    devuelve: "Nada: sólo demora.",
    correAgente: true,
  },
  {
    actionType: "Approval",
    nombre: "Aprobación",
    detalle:
      "Frena el workflow hasta que una persona apruebe o rechace desde la app.",
    parametros: [
      {
        nombre: "mensaje",
        tipo: "texto",
        detalle: "Qué se le pide aprobar a la persona.",
      },
    ],
    devuelve: "aprobado (booleano) y quién respondió.",
    correAgente: true,
  },
  {
    actionType: "Loop",
    nombre: "Bucle",
    detalle: "Repite los pasos internos sobre una lista.",
    parametros: [
      {
        nombre: "source",
        tipo: "texto",
        obligatorio: true,
        detalle:
          'La lista sobre la que iterar, como referencia a un campo lista de un paso anterior: "{{@m:Buscar pagos.payments}}". Es el único campo que lee el motor (config.source); "items" no lo lee nadie.',
      },
      {
        nombre: "steps",
        tipo: "lista",
        obligatorio: true,
        detalle:
          "Los pasos internos que se repiten, cada uno con su id y su actionType.",
      },
    ],
    devuelve:
      "results: un resultado por vuelta; items: el ítem que se procesó en esa vuelta; count; failed y filtered con sus totales.",
    correAgente: true,
    revisarEnEditor: "el alcance de cada vuelta se revisa en el editor.",
  },
  {
    actionType: "Unir",
    nombre: "Unir",
    detalle: "Junta varias ramas en una sola y sigue.",
    parametros: [],
    devuelve: "result: lo que traía la rama que llegó.",
    correAgente: true,
  },
  {
    actionType: "Frontend",
    nombre: "Frontend (página)",
    detalle:
      "Publica la página del workflow: es lo que ve la persona. Se arma con pagina_publicar y se lee con pagina_leer.",
    parametros: [
      {
        nombre: "pagina",
        tipo: "objeto",
        detalle:
          "La página json-render. Se publica con pagina_publicar, no editando el nodo a mano.",
      },
    ],
    devuelve: "Nada: publica la página.",
    correAgente: true,
    revisarEnEditor: "el diseño de la página se revisa en el editor.",
  },
  {
    actionType: "HTTP Request",
    nombre: "HTTP Request",
    detalle: "Llama a un servicio externo por HTTP.",
    parametros: [],
    devuelve: "status, body y headers de la respuesta.",
    correAgente: false,
    revisarEnEditor:
      "una llamada a un servicio externo no se valida desde acá y un agente no la corre: se revisa y la dispara una persona en el editor.",
  },
  {
    actionType: "Database Query",
    nombre: "Database Query",
    detalle: "Consulta una base externa conectada al proyecto.",
    parametros: [],
    devuelve: "Las filas que devuelva la consulta.",
    correAgente: false,
    revisarEnEditor:
      "una base externa no se valida desde acá y un agente no la corre: se revisa y la dispara una persona en el editor.",
  },
  // Los pasos propios del proyecto salen de una sola tabla
  // (lib/steps/contrato.ts): el catalogo y el validador leen lo mismo, asi que
  // un agente no tiene que adivinar que devuelve cada uno.
  ...PASOS_PROYECTO.map((c) => ({
    actionType: c.actionType,
    nombre: c.actionType,
    detalle: c.detalle,
    parametros: c.entradas.map((e) => ({
      nombre: e.nombre,
      tipo: e.tipo,
      obligatorio: e.obligatorio,
      detalle: e.detalle,
    })),
    devuelve: devolucionEnTexto(c),
    correAgente: false,
    revisarEnEditor:
      "los parametros de este paso se revisan en el editor; aca se revisa que esten los obligatorios y que cada referencia a su salida use un campo que el paso devuelve.",
  })),
];

/** Disparadores: el paso que arranca el workflow. */
export const DISPARADORES_CATALOGO = [
  {
    tipo: "Manual",
    detalle:
      "Lo dispara una persona desde la app o un agente con workflow_ejecutar.",
  },
  { tipo: "Schedule", detalle: "Se dispara solo, con una frecuencia." },
  { tipo: "Webhook", detalle: "Lo llama un sistema externo por URL." },
  {
    tipo: "Formulario",
    detalle: "Lo dispara una persona que completa un formulario.",
  },
];

const POR_TIPO = new Map(PASOS_CATALOGO.map((p) => [p.actionType, p]));

export const ACTION_TYPES_CONOCIDOS: ReadonlySet<string> = new Set(
  POR_TIPO.keys()
);

export function pasoPorTipo(actionType: string): PasoCatalogo | undefined {
  return POR_TIPO.get(actionType);
}

/** Un actionType con barra es una integración ("slack/send-message"). */
export function esIntegracion(actionType: string): boolean {
  return actionType.includes("/");
}

const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Un texto que es un número ("0", "-5") o una referencia que se resuelve en la corrida. */
const esNumeroOTexto = (valor: unknown): boolean => {
  if (typeof valor === "number") {
    return Number.isFinite(valor);
  }
  if (typeof valor !== "string") {
    return false;
  }
  const t = valor.trim();
  if (t === "") {
    return false;
  }
  if (RE_ES_NUMERO.test(t)) {
    return true;
  }
  return RE_REFERENCIA.test(t);
};

/** Un número venga como número o como texto; null si no es un número. */
function numeroDeConfig(valor: unknown): number | null {
  if (typeof valor === "number") {
    return valor;
  }
  if (typeof valor === "string" && RE_NUMERO_TEXTO.test(valor)) {
    return Number(valor);
  }
  return null;
}

const esListaOJson = (valor: unknown): boolean => {
  if (Array.isArray(valor)) {
    return true;
  }
  if (typeof valor !== "string") {
    return false;
  }
  try {
    const v = JSON.parse(valor);
    return Array.isArray(v);
  } catch {
    return RE_REFERENCIA.test(valor);
  }
};

const coincideTipo = (valor: unknown, tipo: TipoParametro): boolean => {
  switch (tipo) {
    case "texto":
      return typeof valor === "string" && valor.trim().length > 0;
    case "numero":
      return esNumeroOTexto(valor);
    case "booleano":
      return typeof valor === "boolean";
    case "objeto":
      return esObjeto(valor);
    case "lista":
      return esListaOJson(valor);
    default:
      return valor !== undefined && valor !== null;
  }
};

export type ResultadoValidacion = {
  errores: string[];
  advertencias: string[];
};

type NodoEntrada = {
  id?: unknown;
  type?: unknown;
  data?: { label?: unknown; type?: unknown; config?: Record<string, unknown> };
};

const etiquetaDe = (nodo: NodoEntrada, i: number): string => {
  const etiqueta = texto(nodo.data?.label);
  const id = texto(nodo.id);
  if (etiqueta && id) {
    return `"${etiqueta}" (${id})`;
  }
  return etiquetaConId(etiqueta, id, i);
};

/** Cómo nombrar un paso en un mensaje: con etiqueta, con id, o por posición. */
function etiquetaConId(etiqueta: string, id: string, i: number): string {
  if (etiqueta) {
    return `"${etiqueta}"`;
  }
  if (id) {
    return `"${id}"`;
  }
  return `paso ${i + 1}`;
}

const esTrigger = (nodo: NodoEntrada): boolean => {
  const tipo = texto(nodo.data?.type) || texto(nodo.type);
  return tipo === "trigger" || texto(nodo.data?.config?.triggerType) !== "";
};

function validarDatos(
  etiqueta: string,
  config: Record<string, unknown>,
  errores: string[],
  advertencias: string[]
): void {
  const operacion = texto(config.operation);
  if (!operacion) {
    errores.push(
      `paso ${etiqueta}: el paso Datos no dice qué operación hace. Elegí una: ${OPERACIONES_DATOS.map((o) => o.id).join(", ")} (en pasos_catalogo está el detalle de cada una).`
    );
    return;
  }
  const def = OPERACIONES_DATOS.find((o) => o.id === operacion);
  if (!def) {
    errores.push(
      `paso ${etiqueta}: "${operacion}" no es una operación de Datos. Las que existen: ${OPERACIONES_DATOS.map((o) => o.id).join(", ")}. ${
        operacion === "subtract" || operacion === "restar"
          ? "Para restar se usa add con amount negativo."
          : "Mirá pasos_catalogo para ver los parámetros de cada una."
      }`
    );
    return;
  }
  validarParametros(etiqueta, config, def, errores);
  if (def.id === "applyTogether") {
    validarApplyTogether(etiqueta, config, errores);
  }
  if (def.id === "add") {
    if (config.amount === undefined) {
      advertencias.push(
        `paso ${etiqueta}: "add" sin "amount" no suma nada; revisalo en el editor.`
      );
    }
    const min = config.min;
    const max = config.max;
    const nMin = numeroDeConfig(min);
    const nMax = numeroDeConfig(max);
    if (nMin !== null && nMax !== null && nMin > nMax) {
      errores.push(
        `paso ${etiqueta}: el mínimo (${nMin}) es mayor que el máximo (${nMax}), así que la suma nunca se va a aplicar.`
      );
    }
  }
}

/**
 * Revisa los pasos de un grafo. Devuelve errores (no se guarda) y
 * advertencias (se guarda, pero la respuesta no dice que esté listo).
 */
export type IntegracionConocida = {
  /** Parámetros obligatorios de la acción, por su clave de config. */
  requeridos: string[];
};

/** Lo que comparten los chequeos de un paso. */
type ArgsValidacion = {
  etiqueta: string;
  config: Record<string, unknown>;
  errores: string[];
  advertencias: string[];
};

export type OpcionesValidacion = {
  /** Acciones de integración que existen ("resend/send-email") y sus obligatorios. */
  integracionesConocidas?: ReadonlyMap<string, IntegracionConocida>;
  /** Con confirmación explícita, una integración desconocida se avisa en vez de rechazarse. */
  permitirIntegracionesDesconocidas?: boolean;
};

export function validarPasos(
  nodos: unknown[],
  opciones: OpcionesValidacion = {}
): ResultadoValidacion {
  const errores: string[] = [];
  const advertencias: string[] = [];

  (nodos as NodoEntrada[]).forEach((nodo, i) => {
    if (esTrigger(nodo)) {
      return;
    }
    const etiqueta = etiquetaDe(nodo, i);
    const config = esObjeto(nodo.data?.config)
      ? (nodo.data?.config as Record<string, unknown>)
      : {};
    const actionType = texto(config.actionType);

    if (!actionType) {
      errores.push(
        `paso ${etiqueta}: no tiene actionType. Los pasos que existen: ${PASOS_CATALOGO.map((p) => p.actionType).join(", ")} (detalle en pasos_catalogo).`
      );
      return;
    }

    const def = POR_TIPO.get(actionType);
    if (!def) {
      validarIntegracion({
        etiqueta,
        config,
        errores,
        advertencias,
        actionType,
        opciones,
      });
      return;
    }

    // Un solo campo, el que lee el motor: config.condition. "expression" no
    // se acepta como alias a propósito: tener dos nombres fue el problema.
    if (actionType === "Condition") {
      validarCondicion(etiqueta, config, errores);
    }

    // Parámetros cuya falta ya se explicó con el mensaje específico: la lista
    // genérica de obligatorios no repite el mismo error.
    const yaAvisados = new Set<string>();
    if (actionType === "Loop") {
      validarLoopItems({
        etiqueta,
        config,
        errores,
        advertencias,
        yaAvisados,
      });
    }

    validarParametrosDePaso({
      etiqueta,
      config,
      errores,
      advertencias,
      actionType,
      def,
      yaAvisados,
    });
    if (def.revisarEnEditor) {
      advertencias.push(`paso ${etiqueta}: ${def.revisarEnEditor}`);
    }
  });

  return { errores, advertencias };
}

/**
 * Cómo se escribe una referencia a la salida de otro paso. Es la única forma
 * que resuelve el motor (lib/workflow-executor.workflow.ts, processTemplates):
 * la forma vieja "{{Etiqueta.campo}}" NO se resuelve y llega literal al texto.
 */
export const REFERENCIAS =
  'Referencias a la salida de otro paso: {{@idDelPaso:EtiquetaDelPaso.campo}}, por ejemplo {{@d:Guardar artículo.record.value.stock}} para el stock que dejó el paso "d". La forma sin arroba ({{Etiqueta.campo}}) no la resuelve el motor: si la usás, el texto llega tal cual al mail o al campo.';

/** Una línea por operación del paso, con sus parámetros. */
function lineaDeOperacion(op: {
  id: string;
  detalle: string;
  devuelve: string;
  parametros: { nombre: string; tipo: string; obligatorio?: boolean }[];
}): string {
  const params = op.parametros
    .map((p) => `${p.nombre}:${p.tipo}${p.obligatorio ? " (obligatorio)" : ""}`)
    .join(", ");
  return `  - ${op.id}: ${op.detalle}${params ? ` Parámetros: ${params}.` : ""} Devuelve: ${op.devuelve}`;
}

/** Texto del catálogo para la herramienta pasos_catalogo. */
export function catalogoEnTexto(): string {
  const lineas: string[] = [
    "Pasos que existen, con sus operaciones y parámetros:",
  ];
  for (const paso of PASOS_CATALOGO) {
    lineas.push("");
    lineas.push(
      `${paso.actionType}${paso.correAgente ? "" : " (no lo corre un agente)"}: ${paso.detalle}`
    );
    lineas.push(...lineasDePaso(paso));
    if (paso.revisarEnEditor) {
      lineas.push(`  Ojo: ${paso.revisarEnEditor}`);
    }
  }
  lineas.push("");
  lineas.push(
    `Disparadores (config.triggerType): ${DISPARADORES_CATALOGO.map((d) => `${d.tipo} — ${d.detalle}`).join("; ")}.`
  );
  lineas.push(
    'Un paso de integración va como "servicio/accion" (por ejemplo "slack/send-message"): se puede armar y sus parámetros obligatorios se revisan, pero no lo corre un agente.'
  );
  lineas.push(REFERENCIAS);
  return lineas.join("\n");
}

/** Operaciones (o parámetros) de un paso del catálogo. */
function lineasDePaso(paso: (typeof PASOS_CATALOGO)[number]): string[] {
  if (paso.operaciones) {
    return paso.operaciones.map(lineaDeOperacion);
  }
  if (paso.parametros && paso.parametros.length > 0) {
    const params = paso.parametros
      .map(
        (p) =>
          `${p.nombre}:${p.tipo}${p.obligatorio ? " (obligatorio)" : ""} — ${p.detalle}`
      )
      .join("; ");
    return [`  Parámetros: ${params}. Devuelve: ${paso.devuelve}`];
  }
  return [`  Sin parámetros. Devuelve: ${paso.devuelve}`];
}

/** applyTogether: la lista de operaciones puede llegar como lista o como texto JSON. */
function validarApplyTogether(
  etiqueta: string,
  config: Record<string, unknown>,
  errores: string[]
): void {
  const crudo = config.operations;
  let ops: unknown = crudo;
  if (typeof crudo === "string") {
    try {
      ops = JSON.parse(crudo);
    } catch {
      errores.push(
        `paso ${etiqueta}: "operations" es texto pero no es una lista JSON válida. Mandala como lista o como texto JSON de una lista.`
      );
      return;
    }
  }
  if (Array.isArray(ops)) {
    if (ops.length === 0) {
      errores.push(
        `paso ${etiqueta}: "operations" está vacío; sin operaciones no hay nada que aplicar.`
      );
    }
    ops.forEach((op, i) => {
      if (!esObjeto(op)) {
        errores.push(
          `paso ${etiqueta}: la operación ${i + 1} de "operations" no es un objeto.`
        );
        return;
      }
      const nombre = texto(op.operation);
      const anidada = OPERACIONES_DATOS.find((o) => o.id === nombre);
      if (!(nombre && anidada)) {
        errores.push(
          `paso ${etiqueta}: la operación ${i + 1} de "operations" usa "${
            nombre || "(sin operation)"
          }", que no existe. Las que existen adentro de applyTogether: save, saveIfAbsent, updateIfMatches, add, read, list.`
        );
        return;
      }
      if (nombre === "applyTogether" || nombre === "fields") {
        errores.push(
          `paso ${etiqueta}: la operación ${i + 1} no puede ser "${nombre}" adentro de applyTogether.`
        );
        return;
      }
      if (!texto(op.collection)) {
        errores.push(
          `paso ${etiqueta}: la operación ${i + 1} (${nombre}) no dice "collection".`
        );
      }
    });
  }
}

/** Parámetros obligatorios y de tipo, contra la definición de la operación. */
function validarParametros(
  etiqueta: string,
  config: Record<string, unknown>,
  def: {
    id: string;
    parametros: {
      nombre: string;
      tipo: TipoParametro;
      obligatorio?: boolean;
      detalle: string;
    }[];
  },
  errores: string[]
): void {
  for (const p of def.parametros) {
    const valor = config[p.nombre];
    if (valor === undefined || valor === null || valor === "") {
      if (p.obligatorio) {
        errores.push(
          `paso ${etiqueta}: a la operación "${def.id}" le falta "${p.nombre}" (${p.tipo}). ${p.detalle}`
        );
      }
      continue;
    }
    if (!coincideTipo(valor, p.tipo)) {
      errores.push(
        `paso ${etiqueta}: "${p.nombre}" tiene que ser ${p.tipo} y llegó ${
          Array.isArray(valor) ? "una lista" : typeof valor
        }. ${p.detalle}`
      );
    }
  }
}

/** Un paso cuya acción no está en el catálogo: integración conocida o desconocida. */
function validarIntegracion(
  args: ArgsValidacion & {
    actionType: string;
    opciones: OpcionesValidacion;
  }
): void {
  const { etiqueta, actionType, config, opciones, errores, advertencias } =
    args;
  if (!esIntegracion(actionType)) {
    errores.push(
      `paso ${etiqueta}: "${actionType}" no es un paso que exista. Los que existen: ${PASOS_CATALOGO.map((p) => p.actionType).join(", ")}. Si es una integración, va como "servicio/accion", por ejemplo "slack/send-message".`
    );
    return;
  }
  const conocida = opciones.integracionesConocidas?.get(actionType);
  if (opciones.integracionesConocidas && !conocida) {
    avisarIntegracionInexistente(actionType, opciones, errores, advertencias);
    return;
  }
  if (conocida) {
    validarRequeridosDeIntegracion({
      etiqueta,
      actionType,
      config,
      conocida,
      errores,
    });
  }
  advertencias.push(
    `paso ${etiqueta}: es una integración (${actionType}). Los parámetros obligatorios se revisan acá, pero lo que hace el servicio y sus credenciales se prueban en el editor. Un agente no la corre: la corrida la dispara una persona.`
  );
}

/** Integración con forma "servicio/accion" que no está en el catálogo. */
function avisarIntegracionInexistente(
  actionType: string,
  opciones: OpcionesValidacion,
  errores: string[],
  advertencias: string[]
): void {
  const conocidas = opciones.integracionesConocidas;
  const servicio = actionType.split("/")[0];
  const delMismoServicio = [...(conocidas?.keys() ?? [])].filter((id) =>
    id.startsWith(`${servicio}/`)
  );
  const mensaje = `paso: "${actionType}" no es una acción de integración que exista.${
    delMismoServicio.length
      ? ` De ${servicio} hay: ${delMismoServicio.join(", ")}.`
      : " Mirá integraciones_catalogo para ver las que hay."
  } La corrida va a fallar así. Si igual la querés guardar, repetí la llamada con { "confirmar": true }.`;
  if (opciones.permitirIntegracionesDesconocidas) {
    advertencias.push(mensaje);
  } else {
    errores.push(mensaje);
  }
}

/** Campos obligatorios que declara la acción del catálogo. */
function validarRequeridosDeIntegracion(args: {
  etiqueta: string;
  actionType: string;
  config: Record<string, unknown>;
  conocida: { requeridos: string[] };
  errores: string[];
}): void {
  const { etiqueta, actionType, config, conocida, errores } = args;
  const faltan = conocida.requeridos.filter((campo) => {
    const v = config[campo];
    return (
      v === undefined ||
      v === null ||
      (typeof v === "string" && v.trim() === "")
    );
  });
  if (faltan.length === 0) {
    return;
  }
  errores.push(
    `paso ${etiqueta}: a ${actionType} le falta${faltan.length > 1 ? "n" : ""} ${faltan
      .map((f) => `"${f}"`)
      .join(
        ", "
      )}. Son obligatorios para esa acción (mirá integraciones_catalogo para los nombres y tipos).`
  );
}

/** Parámetros obligatorios del paso, sin repetir los que ya se avisaron. */
function validarParametrosDePaso(
  args: ArgsValidacion & {
    actionType: string;
    def: {
      parametros?: {
        nombre: string;
        tipo: TipoParametro;
        obligatorio?: boolean;
        detalle: string;
      }[];
    };
    yaAvisados: Set<string>;
  }
): void {
  const {
    etiqueta,
    actionType,
    config,
    def,
    yaAvisados,
    errores,
    advertencias,
  } = args;
  if (actionType === "Datos") {
    validarDatos(etiqueta, config, errores, advertencias);
    return;
  }
  if (actionType === "Condition") {
    // Ya se revisó arriba: no repetir el mismo error por la lista genérica.
    return;
  }
  for (const p of def.parametros ?? []) {
    if (!yaAvisados.has(p.nombre)) {
      validarParametro({ etiqueta, actionType, config, p, errores });
    }
  }
}

/** Un parámetro declarado por el catálogo: presente y del tipo correcto. */
function validarParametro(args: {
  etiqueta: string;
  actionType: string;
  config: Record<string, unknown>;
  p: {
    nombre: string;
    tipo: TipoParametro;
    obligatorio?: boolean;
    detalle: string;
  };
  errores: string[];
}): void {
  const { etiqueta, actionType, config, p, errores } = args;
  const valor = config[p.nombre];
  if (valor === undefined || valor === null || valor === "") {
    if (p.obligatorio) {
      errores.push(
        `paso ${etiqueta}: al paso ${actionType} le falta "${p.nombre}" (${p.tipo}). ${p.detalle}`
      );
    }
    return;
  }
  if (coincideTipo(valor, p.tipo)) {
    return;
  }
  errores.push(
    `paso ${etiqueta}: "${p.nombre}" tiene que ser ${p.tipo} y llegó ${
      Array.isArray(valor) ? "una lista" : typeof valor
    }. ${p.detalle}`
  );
}

/** La condición del paso: el motor lee `condition`, no `expression`. */
function validarCondicion(
  etiqueta: string,
  config: Record<string, unknown>,
  errores: string[]
): void {
  if (texto(config.condition)) {
    return;
  }
  errores.push(
    `paso ${etiqueta}: a la condición le falta "condition", que es la expresión (por ejemplo "{{@d:Guardar.record.value.stock}} > 0"). ${
      texto(config.expression)
        ? 'Llegó en "expression": ese campo no lo lee el motor, mandala en "condition".'
        : "Es el único campo que lee el motor."
    }`
  );
}

/** La lista del Loop va en `source`; `items` es el nombre viejo. */
function validarLoopItems(args: {
  etiqueta: string;
  config: Record<string, unknown>;
  errores: string[];
  advertencias: string[];
  yaAvisados: Set<string>;
}): void {
  const { etiqueta, config, errores, advertencias, yaAvisados } = args;
  if (!texto(config.items)) {
    return;
  }
  if (!texto(config.source)) {
    errores.push(
      `paso ${etiqueta}: la lista del Bucle va en "source", no en "items". El motor lee "source" (por ejemplo "{{@m:Buscar pagos.payments}}"); "items" no lo lee nadie.`
    );
    yaAvisados.add("source");
    return;
  }
  advertencias.push(
    `paso ${etiqueta}: "items" no lo lee el motor; la lista que se recorre es "source".`
  );
}
