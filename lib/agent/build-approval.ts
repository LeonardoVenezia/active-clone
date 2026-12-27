/**
 * La aprobación del esqueleto: el armado no toca el lienzo hasta que el usuario
 * dice que sí. Tres respuestas ("sí, dale" / "cambiá algo" / "armalo directo") y
 * un silencio que nunca es aprobación. Ver docs/esqueleto-primero.md, sección 4.
 *
 * Sin base de datos y sin red: la decisión es una función del texto.
 */

/** Cómo se cierra un trabajo que espera el OK: no es fallido ni parcial. */
export const AWAITING_APPROVAL_STATUS = "awaiting_approval" as const;
/** A los 30 minutos se cierra la fila; la propuesta NO vence. */
export const APPROVAL_SWEEP_MS = 30 * 60 * 1000;

export type ApprovalAnswer = "approve" | "change" | "direct" | "new";

const APPROVE = [
  /^\s*(s[ií]|dale|ok|okey|de una|de una vez|listo|perfecto|va|vamos|adelante|hacelo|hacelo as[ií]|aprobado|apruebo|confirmo|s[ií],?\s*dale)\b/i,
  /^\s*(s[ií]|ok|dale)[\s,.]*(dale|hacelo|armalo|metele|mandale)\b/i,
  /\b(apruebo|aprobado|est[aá] bien as[ií]|as[ií] est[aá] bien|me gusta as[ií]|dale con eso)\b/i,
];
const DIRECT =
  /\b(armalo directo|arm[aá]lo directo|directo|sin preguntar|no me preguntes|metele sin preguntar|sin aprobaci[oó]n)\b/i;
const CHANGE =
  /\b(cambi[aá]|cambiame|cambiar|cambiale|cambiemos|correg[ií]|modific[aá]|sac[aá]|quit[aá]|agreg[aá]|sum[aá]|en vez de|mejor|no me gusta|prefiero|hacelo con)/i;

/**
 * Qué quiso decir el usuario. "new" es un pedido nuevo: el trabajo guardado se
 * cierra y gana el nuevo. El silencio nunca llega acá como "approve".
 */
export function classifyApprovalAnswer(text: string): ApprovalAnswer {
  const t = text.trim();
  if (!t) {
    return "new";
  }
  if (DIRECT.test(t)) {
    return "direct";
  }
  if (CHANGE.test(t)) {
    return "change";
  }
  if (APPROVE.some((re) => re.test(t))) {
    return "approve";
  }
  return "new";
}

/** La fecha de creación en milisegundos, venga como venga. */
function fechaEnMs(createdAt: string | number | Date): number {
  if (typeof createdAt === "string") {
    return Date.parse(createdAt);
  }
  if (createdAt instanceof Date) {
    return createdAt.getTime();
  }
  return createdAt;
}

/** La propuesta no vence: sólo se cierra la fila para no dejarla colgada. */
export function approvalExpired(
  createdAt: string | number | Date,
  now = Date.now()
): boolean {
  const t = fechaEnMs(createdAt);
  return Number.isFinite(t) && now - t > APPROVAL_SWEEP_MS;
}

/** Lo que ve el usuario: la forma en palabras y la pregunta con las tres salidas. */
export function approvalMessage(outline: string): string {
  const forma = outline.trim();
  return `${forma}\n\n¿Lo armo así? Podés decirme "sí, dale", "cambiá algo" o "armalo directo".`;
}
