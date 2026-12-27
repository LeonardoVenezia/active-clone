/**
 * Tipos de la capa de confiabilidad. Viven aparte del esquema para que la
 * base, el motor y la interfaz compartan la misma forma sin importarse entre
 * sí (el esquema sólo necesita el tipo, no la lógica).
 */

/** Dato concreto de un paso que hizo fallar la corrida. */
export type StepFailureParameter = {
  /** Clave de configuración del paso (por ejemplo "customerEmail"). */
  key: string;
  /** Valor que se envió, ya redactado y recortado. */
  value?: string;
};

/** Lo que respondió el servicio, sin credenciales ni encabezados. */
export type StepFailureProvider = {
  status?: number;
  message: string;
};

/** El mismo error contado para alguien que no lee JSON. */
export type StepFailureBusiness = {
  title: string;
  detail: string;
  hint: string;
};

/** Detalle completo de un paso fallado, guardado en el log del paso. */
export type StepFailureDetail = {
  actionType: string;
  actionLabel: string;
  service?: string;
  attempts: number;
  retryable: boolean;
  parameter?: StepFailureParameter;
  provider?: StepFailureProvider;
  business: StepFailureBusiness;
  /** Error técnico completo, para copiar y mandar a soporte. */
  technical: string;
};

/** Resumen de la falla a nivel corrida, guardado en la ejecución. */
export type RunFailureSummary = {
  logId?: string;
  nodeId: string;
  nodeName: string;
  actionType?: string;
  business: StepFailureBusiness;
  attempts?: number;
  /** Cuántas corridas seguidas fallaron (incluida ésta). */
  streak?: number;
  notified?: boolean;
  /** Motivo por el que no se avisó, cuando no se avisó. */
  noticeSkipped?: string;
};
