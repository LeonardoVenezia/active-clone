/**
 * Acciones con efecto: crean algo, cobran, reembolsan, mandan un mensaje o
 * publican. Un reintento automático después de un timeout puede repetir el
 * efecto (dos cobros, dos envíos, dos facturas) porque nadie manda una clave
 * de idempotencia al servicio.
 *
 * Regla: esas acciones no se reintentan solas nunca. Las lecturas (get, list,
 * search, scrape, lookup) sí, que es donde el reintento sirve.
 */

/** Plata, cobros, reembolsos y comprobantes: lo más caro de duplicar. */
const DINERO = new Set([
  "mercadopago/create-payment-link",
  "mercadopago/refund-payment",
  "mercadopago/create-customer",
  "stripe/create-payment-link",
  "stripe/create-invoice",
  "stripe/create-customer",
  "arca/issue-invoice",
  "alegra/create-contact",
]);

/** Verbo en el id de la acción: crear, mandar, actualizar, borrar, publicar. */
const VERBO_CON_EFECTO =
  /(?:^|[/-])(?:create|crear|send|enviar|put|upload|update|actualizar|delete|borrar|cancel|cancelar|refund|reembols\w*|issue|emitir|publish|publicar|start|iniciar|setup|run-tool|generate|generar|charge|cobro|cobrar|capture|captur\w*|pay|pago|subscribe|suscri\w*|answer|responder|import|importar|mark)(?:[/-]|$)/i;

/** Nombre de paso de HTTP Request, que se reintenta sólo si es una lectura. */
const ES_HTTP_REQUEST = /^http[- ]?request$/i;

/** Acciones donde un reintento puede mover plata dos veces. */
const ES_DINERO = /pago|payment|charge|refund|reembols|invoice|factura/i;

/** Métodos de HTTP Request que cambian algo del otro lado. */
const METODOS_CON_EFECTO = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "post",
  "put",
  "patch",
  "delete",
]);

import type { RetrySettings } from "./retry-policy";

/**
 * ¿Este paso puede duplicar un efecto si se corre dos veces?
 * `actionType` es el id de la acción ("mercadopago/create-payment-link") o el
 * tipo interno del paso ("HTTP Request").
 */
export function accionConEfecto(
  actionType?: string | null,
  config?: Record<string, unknown> | null
): boolean {
  const id = (actionType ?? "").trim();
  if (!id) {
    return false;
  }
  if (DINERO.has(id)) {
    return true;
  }
  if (VERBO_CON_EFECTO.test(id)) {
    return true;
  }
  if (ES_HTTP_REQUEST.test(id)) {
    // La interfaz guarda el método como `httpMethod`; `method` queda por si
    // algún flujo viejo lo tiene así.
    const method = String(config?.method ?? config?.httpMethod ?? "GET");
    return METODOS_CON_EFECTO.has(method);
  }
  return false;
}

/** Qué contarle a la persona cuando el paso no se reintenta por esto. */
export function motivoSinReintento(
  actionType?: string | null,
  config?: Record<string, unknown> | null
): string | null {
  if (!accionConEfecto(actionType, config)) {
    return null;
  }
  const id = actionType ?? "";
  if (DINERO.has(id) || ES_DINERO.test(id)) {
    return "No se reintenta solo: este paso cobra, factura o devuelve plata, y un segundo intento podría duplicarlo. Revisá en el servicio si el primero llegó antes de volver a correrlo.";
  }
  return "No se reintenta solo: este paso crea o manda algo, y un segundo intento podría duplicarlo. Revisá en el servicio si el primero llegó antes de volver a correrlo.";
}

/**
 * Apaga el reintento automático cuando el paso tiene efecto. Todo lo demás
 * sigue igual: las lecturas conservan la configuración del nodo.
 */
export function retrySettingsParaPaso(
  settings: RetrySettings,
  actionType?: string | null,
  config?: Record<string, unknown> | null
): RetrySettings {
  return accionConEfecto(actionType, config)
    ? { ...settings, enabled: false }
    : settings;
}
