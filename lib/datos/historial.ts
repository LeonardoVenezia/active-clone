/**
 * Historial de cambios por registro (lógica pura, sin base de datos).
 *
 * Qué cambió, campo por campo, para poder mostrarlo como una lista con fecha,
 * quién y qué campo. No es un sistema de auditoría: no guarda el registro
 * entero en cada versión, sólo el antes y el después de lo que cambió.
 */

export type CambioDeCampo = {
  campo: string;
  antes: unknown;
  despues: unknown;
};

export type AccionDeCambio = "creado" | "actualizado" | "borrado";

export type CambioDeRegistro = {
  accion: AccionDeCambio;
  cambios: CambioDeCampo[];
};

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function iguales(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Los campos que cambian entre dos valores guardados. */
export function cambiosEntre(
  antes: unknown,
  despues: unknown
): CambioDeCampo[] {
  if (!(esObjeto(antes) || esObjeto(despues))) {
    return iguales(antes, despues)
      ? []
      : [{ campo: "valor", antes: antes ?? null, despues: despues ?? null }];
  }
  const previo = esObjeto(antes) ? antes : {};
  const nuevo = esObjeto(despues) ? despues : {};
  const campos = [...new Set([...Object.keys(previo), ...Object.keys(nuevo)])];
  const cambios: CambioDeCampo[] = [];
  for (const campo of campos.sort()) {
    const a = previo[campo] ?? null;
    const b = nuevo[campo] ?? null;
    if (!iguales(a, b)) {
      cambios.push({ campo, antes: a, despues: b });
    }
  }
  return cambios;
}

/** El cambio que corresponde guardar: creado, actualizado (si algo cambió) o borrado. */
export function cambioAregistrar(
  antes: unknown,
  despues: unknown,
  existia: boolean
): CambioDeRegistro | null {
  if (!existia) {
    return { accion: "creado", cambios: cambiosEntre(null, despues) };
  }
  const cambios = cambiosEntre(antes, despues);
  if (cambios.length === 0) {
    return null;
  }
  return { accion: "actualizado", cambios };
}

/** El cambio de un borrado: se guarda lo que tenía el registro. */
export function cambioDeBorrado(antes: unknown): CambioDeRegistro {
  return { accion: "borrado", cambios: cambiosEntre(antes, null) };
}

/**
 * Cómo se nombra al que hizo el cambio cuando lo hizo un workflow: con el
 * nombre si lo tenemos, si no con el id, y si no hay ninguno, "Un workflow".
 */
export function etiquetaDeWorkflow(
  nombre: unknown,
  workflowId: unknown
): string {
  const limpio = typeof nombre === "string" ? nombre.trim() : "";
  if (limpio) {
    return `Workflow: ${limpio}`;
  }
  const id = typeof workflowId === "string" ? workflowId.trim() : "";
  if (id) {
    return `Workflow: ${id}`;
  }
  return "Un workflow";
}
