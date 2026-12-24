/**
 * Errores de la superficie MCP que enseñan.
 *
 * Regla del producto (Leo, 24-dic): un error no dice "no autorizado". Dice
 * qué necesitaba la operación, qué opción la habilita, quién puede cambiarla y
 * en qué pantalla está. El agente externo tiene que poder resolverlo solo o
 * pedirle a la persona correcta la cosa correcta.
 *
 * Módulo puro: no toca red ni base, así que se prueba offline.
 */

import type { McpToolResult } from "./tools";

export type Ayuda = {
  /** Qué pasó, en una frase, con el dato concreto. */
  error: string;
  /** Qué puede hacer el agente ahora, sin ayuda de nadie. */
  comoSeguir?: string;
  /** Quién destraba esto, con nombre de rol y pantalla. */
  quienPuede?: string;
  /** Pantalla o herramienta exacta donde se cambia. */
  donde?: string;
};

const unir = (partes: (string | undefined)[]) =>
  partes.filter((p): p is string => Boolean(p && p.trim())).join(" ");

/** Error con las cuatro respuestas juntas: texto para el agente y campos para el programa. */
export function explicar(ayuda: Ayuda, extra: Record<string, unknown> = {}): McpToolResult {
  return {
    contenido: {
      ok: false,
      error: ayuda.error,
      ...(ayuda.comoSeguir ? { comoSeguir: ayuda.comoSeguir } : {}),
      ...(ayuda.quienPuede ? { quienPuede: ayuda.quienPuede } : {}),
      ...(ayuda.donde ? { donde: ayuda.donde } : {}),
      ...extra,
    },
    texto: unir([ayuda.error, ayuda.comoSeguir, ayuda.quienPuede, ayuda.donde]),
    isError: true,
  };
}

/** Falta un dato en la llamada: se arregla del lado del agente. */
export function faltaDato(campo: string, ejemplo: string): McpToolResult {
  return explicar({
    error: `Falta "${campo}".`,
    comoSeguir: `Mandalo en la misma llamada, por ejemplo ${ejemplo}.`,
  });
}

/** Datos apagado en la instalación: no lo arregla el agente ni el proyecto. */
export function datosApagado(): McpToolResult {
  return explicar({
    error:
      "Datos está apagado en esta instalación, así que no puedo leer ni escribir registros.",
    comoSeguir:
      "Podés seguir armando el workflow y la página; los pasos de Datos van a funcionar cuando se prenda.",
    quienPuede:
      "Lo prende quien administra active-clone, no el dueño del proyecto.",
    donde:
      "En Vercel, proyecto active-clone, Settings, Environment Variables: DATOS_STORAGE_ENABLED=1 y volver a desplegar.",
  });
}

/** El workflow existe, pero no en el proyecto de esta clave. */
export function workflowAjeno(workflowId: string): McpToolResult {
  return explicar({
    error: `No existe el workflow "${workflowId}" en este proyecto.`,
    comoSeguir:
      "Los ids válidos son los que devuelve workflow_listar. Si el workflow está en otro proyecto, hace falta una clave de ese proyecto.",
    quienPuede:
      "El dueño del proyecto puede emitir una clave del proyecto donde está el workflow.",
    donde: "En la app, Configuración, Claves de agente.",
  });
}

/** Un paso del workflow impide que lo corra un agente. */
export function pasoBloqueado(bloqueo: {
  nodo: string;
  accion: string;
  clase: "dinero" | "integracion";
}): McpToolResult {
  const { nodo, accion, clase } = bloqueo;
  if (clase === "dinero") {
    return explicar(
      {
        error: `No ejecuto este workflow: el paso "${nodo}" (${accion}) puede mover plata.`,
        comoSeguir:
          "Puedo crearlo, editarlo y dejarlo listo, pero la corrida la dispara una persona.",
        quienPuede:
          "El dueño del proyecto lo abre en la app y toca Ejecutar, o saca ese paso y me pide que lo vuelva a armar sin plata.",
        donde: "En la app, el workflow, botón Ejecutar.",
      },
      { bloqueos: [bloqueo] }
    );
  }
  return explicar(
    {
      error: `No ejecuto este workflow: el paso "${nodo}" (${accion}) habla con un servicio externo.`,
      comoSeguir:
        "Puedo armarlo, editarlo y publicar la página; correrlo lo hace una persona para que nada salga a un servicio real sin que alguien lo vea.",
      quienPuede:
        "El dueño del proyecto lo abre en la app y toca Ejecutar. Hoy no hay forma de habilitarle integraciones a una clave de agente.",
      donde: "En la app, el workflow, botón Ejecutar.",
    },
    { bloqueos: [bloqueo] }
  );
}

/** El workflow está activo: primero se pausa, y eso lo hace una persona. */
export function workflowActivo(nombre: string, workflowId: string): McpToolResult {
  return explicar({
    error: `No borro "${nombre}" porque está activo: podría estar escuchando eventos y borrarlo dejaría corridas a medias.`,
    comoSeguir:
      "Pausalo y volvé a pedir el borrado. Si no querés borrarlo, también podés dejarlo pausado y listo.",
    quienPuede:
      "El dueño del proyecto o quien tenga el workflow compartido lo pausa.",
    donde: `En la app, /workflows/${workflowId}, el botón Activar o Pausar.`,
  });
}

/** El workflow tiene corridas: se borran con él, y hay que decirlo antes. */
export function workflowConCorridas(
  nombre: string,
  corridas: number
): McpToolResult {
  return explicar(
    {
      error: `"${nombre}" tiene ${corridas} corrida(s) guardada(s), y se van a borrar con el workflow.`,
      comoSeguir:
        'Si es lo que querés, repetí la llamada con { "confirmar": true }. Si no, dejalo como está.',
      quienPuede:
        "El dueño del proyecto, o quien tenga el workflow compartido, decide si se borra junto con sus corridas. No hay forma de borrar el workflow y quedarse con el historial.",
      donde: "En la app, /workflows, el workflow, Historial, para revisarlas antes.",
    },
    { corridas, requiereConfirmacion: true }
  );
}

/** El flujo no pasa el validador del builder: se devuelven los errores con el nodo. */
export function flujoInvalido(errores: string[]): McpToolResult {
  return explicar(
    {
      error: `El workflow no pasa la validación: ${errores.length} problema(s). ${errores.slice(0, 3).join(" | ")}`,
      comoSeguir:
        "Corregí lo que dice cada línea y volvé a llamar a workflow_editar. Los errores completos vienen en el campo errores, uno por problema.",
      quienPuede:
        "Si el problema es de un paso de integración, primero hay que conectarlo en la app.",
      donde: "En la app, el workflow, panel de revisión del editor.",
    },
    { errores }
  );
}
