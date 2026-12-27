/**
 * Qué puede correr un agente externo y qué no.
 *
 * Regla de Leo (24-dic): el agente arma y edita todo; lo único duro es la
 * plata. Un workflow con un paso de pago no se ejecuta nunca desde una clave
 * de agente. Un workflow con un paso contra un servicio externo tampoco, hoy:
 * el agente lo deja listo y la corrida la dispara una persona.
 *
 * Todo lo demás (disparador, Datos, Fórmula, condiciones, esperas, aprobación,
 * bucles, Unir y Frontend) corre sin pedir permiso, porque no sale de la app.
 *
 * Módulo puro: recibe los nodos tal como están guardados y devuelve bloqueos.
 */

export type ClaseBloqueo = "dinero" | "integracion";

export type Bloqueo = {
  /** Etiqueta del nodo, o su id si no tiene etiqueta. */
  nodo: string;
  /** actionType del paso, tal como se ve en el editor. */
  accion: string;
  clase: ClaseBloqueo;
};

/** Pasos que no salen de la app y por lo tanto un agente puede correr. */
const PASOS_SEGUROS = new Set([
  "Datos",
  "Fórmula",
  "Condition",
  "Delay",
  "Approval",
  "Loop",
  "Unir",
  "Frontend",
]);

/** Disparadores: no ejecutan nada por sí mismos. */
const DISPARADORES = new Set([
  "Manual",
  "Schedule",
  "Webhook",
  "Formulario",
  "Form",
]);

/**
 * Integraciones que mueven plata. Se comparan contra la clave de integración
 * del actionType ("mercadopago/create-payment" -> "mercadopago").
 */
const INTEGRACIONES_DE_PLATA = new Set([
  "mercadopago",
  "stripe",
  "paypal",
  "dlocal",
  "uala",
  "modo",
  "transbank",
]);

/** Palabras que delatan una acción de plata, para lo que no está en la lista. */
const ACCION_DE_PLATA =
  /(pago|cobro|charge|payment|refund|reembolso|transferencia|checkout)/i;

type Nodo = {
  id?: unknown;
  type?: unknown;
  data?: {
    label?: unknown;
    type?: unknown;
    config?: {
      actionType?: unknown;
      triggerType?: unknown;
      steps?: unknown;
    };
  };
};

const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const etiqueta = (nodo: Nodo, indice: number): string =>
  texto(nodo.data?.label) || texto(nodo.id) || `paso ${indice + 1}`;

/** Clave de integración de un actionType: "mercadopago/x" -> "mercadopago". */
export function integracionDe(accion: string): string | null {
  const corte = accion.indexOf("/");
  if (corte < 1) {
    return null;
  }
  return accion.slice(0, corte).trim().toLowerCase() || null;
}

function claseDe(accion: string): ClaseBloqueo | null {
  if (!accion || PASOS_SEGUROS.has(accion) || DISPARADORES.has(accion)) {
    return null;
  }
  const integracion = integracionDe(accion);
  if (integracion && INTEGRACIONES_DE_PLATA.has(integracion)) {
    return "dinero";
  }
  if (ACCION_DE_PLATA.test(accion)) {
    return "dinero";
  }
  // Cualquier otro paso con actionType sale de la app: integración, plugin o
  // paso de solución que consulta un servicio.
  return "integracion";
}

/** Pasos del cuerpo de un Loop, que también tienen que pasar el filtro. */
function pasosAnidados(nodo: Nodo): { accion: string; etiqueta: string }[] {
  const pasos = nodo.data?.config?.steps;
  if (!Array.isArray(pasos)) {
    return [];
  }
  return pasos
    .map((paso, i) => {
      const p = paso as { actionType?: unknown; label?: unknown; id?: unknown };
      return {
        accion: texto(p?.actionType),
        etiqueta: texto(p?.label) || texto(p?.id) || `paso interno ${i + 1}`,
      };
    })
    .filter((p) => p.accion !== "");
}

/**
 * Devuelve los pasos que impiden que un agente corra el workflow.
 * Lista vacía = se puede ejecutar.
 */
export function bloqueosParaEjecutar(nodos: unknown): Bloqueo[] {
  if (!Array.isArray(nodos)) {
    return [];
  }
  const bloqueos: Bloqueo[] = [];
  nodos.forEach((crudo, i) => {
    const nodo = (crudo ?? {}) as Nodo;
    const esDisparador =
      texto(nodo.type) === "trigger" ||
      texto(nodo.data?.type) === "trigger" ||
      texto(nodo.data?.config?.triggerType) !== "";
    if (esDisparador) {
      return;
    }
    const accion = texto(nodo.data?.config?.actionType);
    const clase = claseDe(accion);
    if (clase) {
      bloqueos.push({ nodo: etiqueta(nodo, i), accion, clase });
      return;
    }
    for (const anidado of pasosAnidados(nodo)) {
      const claseAnidada = claseDe(anidado.accion);
      if (claseAnidada) {
        bloqueos.push({
          nodo: `${etiqueta(nodo, i)} › ${anidado.etiqueta}`,
          accion: anidado.accion,
          clase: claseAnidada,
        });
      }
    }
  });
  return bloqueos;
}

/** El bloqueo más grave: primero plata, después integración. */
export function bloqueoPrincipal(bloqueos: Bloqueo[]): Bloqueo | null {
  return bloqueos.find((b) => b.clase === "dinero") ?? bloqueos[0] ?? null;
}
