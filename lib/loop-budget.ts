/**
 * Presupuesto de ejecuciones de paso por corrida.
 *
 * Un Loop puede recorrer hasta 50 ítems y tener hasta 3 pasos internos: el peor
 * caso legal de hoy son 150 ejecuciones de paso en una corrida. Con Loops
 * anidados ese número se multiplica (50 ítems por 50 ítems por cada paso), así
 * que la corrida necesita un tope global además del `maxItems` de cada Loop.
 *
 * El tope es 300 ejecuciones de paso:
 * - es el doble del peor caso legal de hoy (150), así que ningún flujo que ya
 *   existe puede quedar cortado por el tope;
 * - con pasos de integración de 0,5 a 1 s cae entre 150 y 300 s, que es el
 *   `maxDuration` de las rutas que corren flujos. Un tope más alto sólo produce
 *   corridas que mueren por timeout, con un mensaje peor.
 *
 * Al pasarse, la corrida corta con un motivo explícito: nunca en silencio.
 */

export const MAX_STEP_EXECUTIONS_PER_RUN = 300;

/** Profundidad máxima de Loops anidados (el Loop de afuera es el nivel 1). */
export const MAX_LOOP_DEPTH = 3;

export type LoopBudget = {
  readonly max: number;
  readonly used: number;
  readonly exhausted: boolean;
  /** Descuenta una ejecución de paso. Devuelve false cuando el tope ya se pasó. */
  spend: () => boolean;
  /** Motivo legible para el usuario: qué pasó y qué puede hacer. */
  message: (loopLabel: string) => string;
};

export function createLoopBudget(
  max: number = MAX_STEP_EXECUTIONS_PER_RUN
): LoopBudget {
  let used = 0;
  let exhausted = false;
  return {
    max,
    get used() {
      return used;
    },
    get exhausted() {
      return exhausted;
    },
    spend() {
      if (exhausted || used >= max) {
        exhausted = true;
        return false;
      }
      used += 1;
      return true;
    },
    message(loopLabel: string) {
      return `Loop "${loopLabel}": la corrida se cortó al llegar al tope de ${max} ejecuciones de paso (${used} hechas). Partí la lista en tramos más chicos o reducí los pasos de adentro del Loop.`;
    },
  };
}
