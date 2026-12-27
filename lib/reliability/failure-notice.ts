/**
 * Aviso por mail cuando una corrida falla.
 *
 * Regla: un aviso por racha de fallas, no uno por corrida. Si el flujo vuelve
 * a fallar dentro de la ventana, no se manda otro mail: se suma al que ya se
 * mandó (la próxima corrida que falle después de la ventana sí avisa, con
 * cuántas fueron).
 */
import type { StepFailureBusiness } from "./types";

/** Minutos durante los que no se repite el aviso para el mismo flujo. */
export const FAILURE_NOTICE_WINDOW_MINUTES = 60;

/** Cuántas corridas seguidas fallaron, contando la primera de la lista. */
export function consecutiveFailures(
  statuses: Array<{ status: string }>
): number {
  let count = 0;
  for (const row of statuses) {
    if (row.status === "error") {
      count += 1;
      continue;
    }
    break;
  }
  return count;
}

export type NoticeDecision = {
  send: boolean;
  reason:
    | "first-failure"
    | "window-passed"
    | "recently-notified"
    | "already-succeeded";
};

/**
 * ¿Corresponde mandar el mail ahora?
 *
 * `lastNotifiedAt` es la última vez que se avisó por este flujo (null si
 * nunca). `now` se pasa siempre explícito para poder probarlo.
 */
export function shouldSendFailureNotice(params: {
  lastNotifiedAt?: Date | string | null;
  now: Date;
  windowMinutes?: number;
}): NoticeDecision {
  const windowMinutes = params.windowMinutes ?? FAILURE_NOTICE_WINDOW_MINUTES;
  if (!params.lastNotifiedAt) {
    return { send: true, reason: "first-failure" };
  }
  const last =
    params.lastNotifiedAt instanceof Date
      ? params.lastNotifiedAt
      : new Date(params.lastNotifiedAt);
  if (Number.isNaN(last.getTime())) {
    return { send: true, reason: "first-failure" };
  }
  const elapsedMs = params.now.getTime() - last.getTime();
  if (elapsedMs < 0) {
    // Reloj raro: no mandamos dos veces por las dudas.
    return { send: false, reason: "recently-notified" };
  }
  if (elapsedMs < windowMinutes * 60_000) {
    return { send: false, reason: "recently-notified" };
  }
  return { send: true, reason: "window-passed" };
}

export type FailureNoticeContent = {
  subject: string;
  text: string;
};

const fmt = (date: Date) =>
  new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(date);

/**
 * Texto del aviso. Sin JSON del proveedor y sin datos sensibles: el detalle
 * técnico queda en la app, detrás del botón de copiar.
 */
export function failureNoticeContent(params: {
  workflowName: string;
  stepName: string;
  business: StepFailureBusiness;
  when: Date;
  streak: number;
  runUrl?: string;
  windowMinutes?: number;
}): FailureNoticeContent {
  const { workflowName, stepName, business, when, streak, runUrl } = params;
  const windowMinutes = params.windowMinutes ?? FAILURE_NOTICE_WINDOW_MINUTES;
  const repeated =
    streak > 1
      ? `Ya son ${streak} corridas seguidas con error desde el último aviso.`
      : "Es la primera corrida con error de esta racha.";
  const lines = [
    `El flujo "${workflowName}" falló.`,
    "",
    `Paso: ${stepName}`,
    `Qué pasó: ${business.title}.`,
    business.detail,
    `Qué hacer: ${business.hint}`,
    "",
    `${repeated} Última falla: ${fmt(when)}.`,
    runUrl
      ? `Ver la corrida: ${runUrl}`
      : "Podés ver el detalle en Historial, dentro de la app.",
    "",
    `No vas a recibir otro aviso de este flujo por los próximos ${windowMinutes} minutos, aunque vuelva a fallar. Si el problema sigue, vas a recibir un solo mail más cuando pase ese tiempo.`,
  ];
  return {
    subject: `Falló "${workflowName}": ${business.title}`,
    text: lines.join("\n"),
  };
}
