/**
 * Qué decirle a la persona cuando una acción falla.
 *
 * Regla: en pantalla va qué pasó y qué hacer, en castellano. El cuerpo crudo
 * de la base (el "Failed query: delete from ..." con sus parámetros), el stack
 * y cualquier detalle técnico se quedan en la consola: no le sirven a quien
 * está usando la app y filtran de más.
 */

export type AccionDeUsuario =
  | "borrar-flujo"
  | "borrar-ejecuciones"
  | "publicar"
  | "volver-a-version"
  | "guardar"
  | "reintentar"
  | "ejecutar"
  | "compartir"
  | "cargar";

export type MensajeDeError = {
  titulo: string;
  detalle: string;
  reintentable: boolean;
};

const TEXTO: Record<AccionDeUsuario, string> = {
  "borrar-flujo": "borrar el flujo",
  "borrar-ejecuciones": "borrar las ejecuciones",
  publicar: "publicar",
  "volver-a-version": "volver a esa versión",
  guardar: "guardar los cambios",
  reintentar: "reintentar la corrida",
  ejecutar: "ejecutar el flujo",
  compartir: "compartir el flujo",
  cargar: "cargar los datos",
};

/** Señales de que el texto es técnico y no se muestra tal cual. */
const PARECE_TECNICO = [
  /failed query/i,
  /params:/i,
  /\bdelete from\b/i,
  /\binsert into\b/i,
  /\bupdate\b[\s\S]{0,60}\bset\b/i,
  /\bselect\b[\s\S]{0,60}\bfrom\b/i,
  /drizzle/i,
  /syntax error/i,
  /violates/i,
  /constraint/i,
  /econn|etimedout|enotfound|ehostunreach/i,
  /at\s+\w+\s+\(.*:\d+:\d+\)/,
  /<html/i,
  /^\s*[[{"]/,
  /\[object /i,
];

/**
 * ¿El mensaje que mandó el servidor se le puede mostrar a una persona?
 * Los del producto ya vienen en castellano y explican el motivo ("El flujo
 * está pausado."). Los de la base son SQL con parámetros: esos no.
 */
export function esMensajeSeguro(mensaje: unknown): mensaje is string {
  if (typeof mensaje !== "string") {
    return false;
  }
  const texto = mensaje.trim();
  if (texto.length === 0 || texto.length > 180 || texto.includes("\n")) {
    return false;
  }
  return !PARECE_TECNICO.some((patron) => patron.test(texto));
}

function estadoDe(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number") {
      return status;
    }
  }
  return null;
}

function mensajeDelServidor(error: unknown): string | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const conMensaje = error as { serverMessage?: unknown; message?: unknown };
  if (esMensajeSeguro(conMensaje.serverMessage)) {
    return conMensaje.serverMessage;
  }
  // ApiError guarda el texto del servidor en `message`.
  if (
    (error as { name?: string }).name === "ApiError" &&
    esMensajeSeguro(conMensaje.message)
  ) {
    return conMensaje.message;
  }
  return null;
}

function generico(accion: AccionDeUsuario): MensajeDeError {
  return {
    titulo: `No se pudo ${TEXTO[accion]}.`,
    detalle: "Probá de nuevo en un momento.",
    reintentable: true,
  };
}

function sesionVencida(): MensajeDeError {
  return {
    titulo: "Tu sesión venció.",
    detalle: "Volvé a entrar y probá de nuevo.",
    reintentable: false,
  };
}

function sinPermiso(accion: AccionDeUsuario): MensajeDeError {
  const soloDuenio = accion === "borrar-flujo" || accion === "publicar";
  return {
    titulo: `No tenés permiso para ${TEXTO[accion]}.`,
    detalle: soloDuenio
      ? "Sólo la persona dueña del flujo puede hacerlo. Pedile que te dé acceso."
      : "Pedile acceso a la persona dueña del flujo.",
    reintentable: false,
  };
}

function noEncontrado(): MensajeDeError {
  return {
    titulo: "No encontramos el flujo.",
    detalle:
      "Puede que lo hayan borrado mientras lo mirabas. Volvé al listado.",
    reintentable: false,
  };
}

function conflicto(
  accion: AccionDeUsuario,
  delServidor: string | null
): MensajeDeError {
  if (delServidor) {
    return {
      titulo: delServidor,
      detalle: "Corregí eso y probá de nuevo.",
      reintentable: true,
    };
  }
  return {
    titulo: `No se pudo ${TEXTO[accion]}.`,
    detalle:
      "Algo cambió mientras lo mirabas. Actualizá la página y probá de nuevo.",
    reintentable: true,
  };
}

function demasiadosIntentos(): MensajeDeError {
  return {
    titulo: "Demasiados intentos seguidos.",
    detalle: "Esperá unos segundos y probá de nuevo.",
    reintentable: true,
  };
}

function fallaDelServidor(accion: AccionDeUsuario): MensajeDeError {
  return {
    titulo: `Algo falló de nuestro lado al ${TEXTO[accion]}.`,
    detalle:
      "No es algo que puedas arreglar vos. Probá de nuevo en un momento; si sigue pasando, escribinos y lo miramos.",
    reintentable: true,
  };
}

function sinConexion(): MensajeDeError {
  return {
    titulo: "No pudimos conectarnos.",
    detalle: "Revisá tu conexión y probá de nuevo.",
    reintentable: true,
  };
}

/** El mensaje para mostrar cuando falla una acción, a partir de cualquier error. */
export function mensajeDeError(
  error: unknown,
  accion: AccionDeUsuario
): MensajeDeError {
  const status = estadoDe(error);
  const delServidor = mensajeDelServidor(error);

  if (status === 401) {
    return sesionVencida();
  }
  if (status === 403) {
    return sinPermiso(accion);
  }
  if (status === 404) {
    return noEncontrado();
  }
  if (status === 400 || status === 409 || status === 422) {
    return conflicto(accion, delServidor);
  }
  if (status === 429) {
    return demasiadosIntentos();
  }
  if (status !== null && status >= 500) {
    return fallaDelServidor(accion);
  }
  if (error instanceof TypeError) {
    return sinConexion();
  }
  if (delServidor) {
    return {
      titulo: delServidor,
      detalle: "Probá de nuevo.",
      reintentable: true,
    };
  }
  return generico(accion);
}

/** Arma el error para `mensajeDeError` a partir de una respuesta de fetch. */
export function errorDeRespuesta(
  status: number,
  cuerpo: unknown
): Error & { status: number; serverMessage?: string } {
  const serverMessage =
    typeof cuerpo === "object" && cuerpo !== null && "error" in cuerpo
      ? (cuerpo as { error?: unknown }).error
      : undefined;
  const error = new Error(
    typeof serverMessage === "string" ? serverMessage : "Request failed"
  ) as Error & { status: number; serverMessage?: string };
  error.status = status;
  if (typeof serverMessage === "string") {
    error.serverMessage = serverMessage;
  }
  return error;
}
