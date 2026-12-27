/**
 * De un error crudo a tres cosas que se puedan usar:
 *   1. el dato exacto que falló (acción, parámetro, respuesta del servicio),
 *   2. el mismo error contado en lenguaje de negocio,
 *   3. el error técnico completo, intacto, para copiar.
 *
 * Funciones puras: sin base de datos y sin red, para poder probarlas solas.
 */
import { redactSensitiveData } from "../utils/redact";
import { isRetryableError, sanitizeErrorText } from "./retry-policy";
import { accionConEfecto } from "./side-effects";
import type {
  StepFailureBusiness,
  StepFailureDetail,
  StepFailureParameter,
  StepFailureProvider,
} from "./types";

const RE_SIN_LETRAS = /[^a-z]/g;
const RE_PREFIJO_HTTP = /^HTTP request failed with status \d{3}:\s*/i;
const RE_FALLO_GENERICO = /^El paso falló\.?$/i;
const RE_CAMEL_A_ESPACIOS = /([a-z0-9])([A-Z])/g;
const RE_ESCAPAR_REGEX = /[.*+?^${}()|[\]\\]/g;
const RE_ESPACIOS = /\s+/g;
const RE_DATO_FALTANTE =
  /no existe|no se ejecut|no se encontró el campo|did not run|was not found or did not run/i;
const RE_LISTA_FALTANTE = /is not a list|no es una lista/i;
const RE_CREDENCIALES =
  /unauthorized|forbidden|credencial|credential|invalid[_ ]?(api[_ ]?key|grant|token)/i;
const RE_RATE_LIMIT = /rate limit|too many requests|demasiadas solicitudes/i;
const RE_NO_ENCONTRADO = /not found|no encontrad/i;
const RE_DATO_INVALIDO =
  /invalid|inv[aá]lid|required|obligatori|mal definid|no es v[aá]lid/i;
const RE_TIMEOUT = /timeout|timed out|etimedout|esockettimedout/i;
const RE_ERROR_DEL_SERVICIO =
  /internal server error|bad gateway|service unavailable|temporarily unavailable/i;
const RE_RED = /network|fetch failed|econn|enotfound|eai_again|socket|dns/i;

/** Los status HTTP que puedan venir escritos en el mensaje del proveedor. */
const RE_PATRONES_DE_STATUS = [
  /status(?:\s*code)?\D{0,3}(\d{3})/i,
  /\bHTTP\/?\s?1\.[01]\D{0,3}(\d{3})/i,
  /\((\d{3})\)/,
  /\b(4\d{2}|5\d{2})\b/,
];
/** Error de nuestro propio código sin mensaje del proveedor. */
const RE_PASO_SIN_MENSAJE =
  /^Step "[^"]*" in node "[^"]*" failed without a specific error message\.?$/i;
/** El proveedor nombra el parámetro que rechazó. */
const RE_PARAMETRO_NOMBRADO =
  /"(?:param|parameter|field|property|attribute|invalid_field)"\s*:\s*"([^"]{1,80})"/i;

const MAX_PARAM_VALUE = 160;
const MAX_PROVIDER_MESSAGE = 600;
const MAX_TECHNICAL = 4000;

const SERVICE_LABELS: Record<string, string> = {
  mercadopago: "Mercado Pago",
  mercadolibre: "Mercado Libre",
  tiendanube: "Tiendanube",
  whatsapp: "WhatsApp Business",
  arca: "ARCA",
  vtex: "VTEX",
  xubio: "Xubio",
  alegra: "Alegra",
  correoargentino: "Correo Argentino",
  enviospack: "Envíopack",
  enviopack: "Envíopack",
  zipnova: "Zipnova",
  composio: "Composio",
  gmail: "Gmail",
  googlesheets: "Google Sheets",
  outlook: "Outlook",
  slack: "Slack",
  notion: "Notion",
  stripe: "Stripe",
  resend: "Resend",
  openai: "OpenAI",
};

/** Nombre legible del servicio a partir del tipo de acción ("tiendanube/x" → "Tiendanube"). */
export function serviceLabel(actionType?: string | null): string | undefined {
  if (!actionType) {
    return;
  }
  const head = actionType
    .split("/")[0]
    ?.toLowerCase()
    .replace(RE_SIN_LETRAS, "");
  if (!head) {
    return;
  }
  return SERVICE_LABELS[head];
}

function truncate(value: string, max: number): string {
  const clean = value.trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function previewValue(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  let text: string;
  if (typeof value === "string") {
    text = value;
  } else {
    try {
      text = JSON.stringify(redactSensitiveData(value));
    } catch {
      text = String(value);
    }
  }
  return truncate(text, MAX_PARAM_VALUE);
}

/** Status HTTP que aparezca en el mensaje, venga como venga. */
export function httpStatusFromError(rawErrorText: string): number | undefined {
  const errorText = sanitizeErrorText(rawErrorText);
  for (const pattern of RE_PATRONES_DE_STATUS) {
    const match = errorText.match(pattern);
    if (match) {
      const status = Number(match[1]);
      if (status >= 100 && status <= 599) {
        return status;
      }
    }
  }
  return;
}

/** Texto del proveedor, sin el prefijo que agrega nuestro propio código. */
function providerMessage(errorText: string): string {
  const cleaned = errorText
    .replace(RE_PREFIJO_HTTP, "")
    .replace(RE_PASO_SIN_MENSAJE, "")
    .replace(RE_FALLO_GENERICO, "")
    .trim();
  return truncate(cleaned || errorText.trim(), MAX_PROVIDER_MESSAGE);
}

const INTERNAL_KEYS = new Set([
  "_context",
  "_dataOrganizationId",
  "_dataCanDefineFields",
  "_companyTimeoutMs",
  "actionType",
  "integrationId",
  "retryEnabled",
  "retryMaxAttempts",
  "retryDelaySeconds",
  "retryInitialDelayMs",
  "retryBackoff",
  "onError",
]);

/**
 * Qué parámetro del paso nombra el error. Primero lo que diga el proveedor
 * (`param`, `field`, `property`), después una clave de la configuración que
 * aparezca en el mensaje.
 */
export function failingParameter(
  errorText: string,
  stepInput?: Record<string, unknown> | null
): StepFailureParameter | undefined {
  const config = stepInput ?? {};
  const named = errorText.match(RE_PARAMETRO_NOMBRADO);
  const candidates: string[] = [];
  if (named?.[1]) {
    candidates.push(named[1]);
  }
  // Claves propias del paso que el mensaje menciona (las más largas primero,
  // para no confundir "email" con "customerEmail").
  const keys = Object.keys(config)
    .filter((clave) => !INTERNAL_KEYS.has(clave) && clave.length > 2)
    .sort((a, b) => b.length - a.length);
  for (const clave of keys) {
    const readable = clave.replace(RE_CAMEL_A_ESPACIOS, "$1 $2");
    const escaped = clave.replace(RE_ESCAPAR_REGEX, "\\$&");
    if (
      new RegExp(`(^|[^a-zA-Z0-9_])${escaped}([^a-zA-Z0-9_]|$)`, "i").test(
        errorText
      ) ||
      new RegExp(`\\b${readable}\\b`, "i").test(errorText)
    ) {
      candidates.push(clave);
      break;
    }
  }
  const key = candidates[0];
  if (!key) {
    return;
  }
  const value = config[key];
  if (value === undefined) {
    return { key };
  }
  // Una clave sensible nunca se muestra, ni siquiera recortada.
  const redacted = redactSensitiveData({ [key]: value }) as Record<
    string,
    unknown
  >;
  return { key, value: previewValue(redacted[key]) };
}

/**
 * Traduce el error a lenguaje de negocio. Nunca devuelve el JSON del
 * proveedor: dice qué pasó, en qué paso, y qué hacer.
 */
export function businessFailure(params: {
  errorText: string;
  actionType?: string | null;
  actionLabel?: string | null;
  parameter?: StepFailureParameter;
  status?: number;
}): StepFailureBusiness {
  const { actionLabel, parameter, status } = params;
  const errorText = sanitizeErrorText(params.errorText);
  const text = errorText.toLowerCase();
  const service = serviceLabel(params.actionType);
  const step = actionLabel?.trim() || "el paso";
  const param = parameter
    ? `El dato que se mandó en "${parameter.key}"${
        parameter.value ? ` (${truncate(parameter.value, 80)})` : ""
      } no fue aceptado.`
    : "";

  const ctx: ContextoDeFalla = { text, status, service, step, param };
  return (
    fallaPorDatoFaltante(ctx) ??
    fallaPorRed(ctx) ??
    fallaPorCredenciales(ctx) ??
    fallaPorLimiteDePedidos(ctx) ??
    fallaPorNoEncontrado(ctx) ??
    fallaPorDatoInvalido(ctx) ??
    fallaPorTimeout(ctx) ??
    fallaPorErrorDelServicio(ctx) ??
    fallaDesconocida(ctx)
  );
}

type ContextoDeFalla = {
  text: string;
  status: number | undefined;
  service: string | undefined;
  step: string;
  param: string;
};

/** Arma la falla en lenguaje de negocio, con el detalle en una sola línea. */
function build(
  title: string,
  detail: string,
  hint: string
): StepFailureBusiness {
  return {
    title,
    detail: detail.replace(RE_ESPACIOS, " ").trim(),
    hint,
  };
}

function fallaPorDatoFaltante(
  ctx: ContextoDeFalla
): StepFailureBusiness | undefined {
  if (RE_DATO_FALTANTE.test(ctx.text)) {
    return build(
      `A "${ctx.step}" le faltó un dato de un paso anterior`,
      "El paso que debía entregar ese dato no se ejecutó o no lo devolvió.",
      "Revisá el orden del flujo y que el paso anterior haya terminado bien; después reintentá."
    );
  }
  if (RE_LISTA_FALTANTE.test(ctx.text)) {
    return build(
      `La lista que recorre "${ctx.step}" no llegó`,
      "El paso anterior no devolvió una lista en el campo que usa este Loop.",
      "Revisá que el paso anterior devuelva una lista y que el campo elegido sea el correcto."
    );
  }
  return;
}

function fallaPorCredenciales(
  ctx: ContextoDeFalla
): StepFailureBusiness | undefined {
  if (
    ctx.status !== 401 &&
    ctx.status !== 403 &&
    !RE_CREDENCIALES.test(ctx.text)
  ) {
    return;
  }
  return build(
    `La conexión con ${ctx.service ?? "el servicio"} no autoriza el pedido`,
    `En "${ctx.step}", ${ctx.service ?? "el servicio"} rechazó las credenciales o los permisos de la conexión.`,
    "Revisá la conexión en Conexiones y volvé a conectarla. Después reintentá este paso."
  );
}

function fallaPorLimiteDePedidos(
  ctx: ContextoDeFalla
): StepFailureBusiness | undefined {
  if (ctx.status !== 429 && !RE_RATE_LIMIT.test(ctx.text)) {
    return;
  }
  return build(
    `${ctx.service ?? "El servicio"} pidió esperar antes de seguir`,
    `En "${ctx.step}", ${ctx.service ?? "el servicio"} recibió demasiados pedidos seguidos y cortó la respuesta.`,
    "Esperá unos minutos y reintentá el paso. Si se repite seguido, conviene espaciar el disparador del flujo."
  );
}

function fallaPorNoEncontrado(
  ctx: ContextoDeFalla
): StepFailureBusiness | undefined {
  if (ctx.status !== 404 && !RE_NO_ENCONTRADO.test(ctx.text)) {
    return;
  }
  return build(
    `${ctx.service ?? "El servicio"} no encontró lo que se le pidió`,
    `En "${ctx.step}", ${ctx.service ?? "el servicio"} no encontró el recurso indicado. ${ctx.param}`,
    "Revisá el identificador que usa este paso: puede que ya no exista o que venga de un paso anterior con otro formato."
  );
}

function fallaPorDatoInvalido(
  ctx: ContextoDeFalla
): StepFailureBusiness | undefined {
  const esStatusDeDato = ctx.status === 400 || ctx.status === 422;
  if (!(esStatusDeDato || RE_DATO_INVALIDO.test(ctx.text))) {
    return;
  }
  return build(
    `Un dato de "${ctx.step}" no es válido`,
    `${ctx.param || "El servicio rechazó los datos del paso."} ${ctx.service ? `${ctx.service} respondió que no puede procesarlos.` : ""}`,
    "Corregí ese dato en el paso y volvé a intentar. Reintentar sin corregirlo va a fallar otra vez."
  );
}

function fallaPorTimeout(
  ctx: ContextoDeFalla
): StepFailureBusiness | undefined {
  const esStatusDeTimeout = ctx.status === 408 || ctx.status === 504;
  if (!(esStatusDeTimeout || RE_TIMEOUT.test(ctx.text))) {
    return;
  }
  return build(
    `${ctx.service ?? "El servicio"} tardó demasiado en responder`,
    `En "${ctx.step}" se agotó el tiempo de espera. No sabemos si el servicio llegó a hacer algo.`,
    "Reintentá el paso en unos minutos y revisá en el servicio si la operación quedó hecha."
  );
}

function fallaPorErrorDelServicio(
  ctx: ContextoDeFalla
): StepFailureBusiness | undefined {
  const esStatusDelServicio =
    ctx.status === 500 || ctx.status === 502 || ctx.status === 503;
  if (!(esStatusDelServicio || RE_ERROR_DEL_SERVICIO.test(ctx.text))) {
    return;
  }
  return build(
    `${ctx.service ?? "El servicio"} tuvo un problema propio`,
    `En "${ctx.step}", ${ctx.service ?? "el servicio"} respondió con un error de su lado (${ctx.status ?? "sin código"}).`,
    "Suele ser pasajero: reintentá el paso en unos minutos. Si sigue, avisale al proveedor."
  );
}

function fallaPorRed(ctx: ContextoDeFalla): StepFailureBusiness | undefined {
  if (!RE_RED.test(ctx.text)) {
    return;
  }
  return build(
    `No se pudo llegar ${ctx.service ? `a ${ctx.service}` : "al servicio"}`,
    `En "${ctx.step}" la conexión se cortó o no resolvió.`,
    "Revisá que el servicio esté en línea y reintentá el paso."
  );
}

function fallaDesconocida(ctx: ContextoDeFalla): StepFailureBusiness {
  return build(
    `"${ctx.step}" no se pudo completar`,
    `${ctx.service ? `${ctx.service} no completó la operación.` : "El paso falló."} ${ctx.param}`,
    "Mirá el error técnico para ver la respuesta del servicio y reintentá el paso."
  );
}

export type BuildFailureInput = {
  actionType?: string | null;
  actionLabel?: string | null;
  error: string;
  stepInput?: Record<string, unknown> | null;
  attempts?: number;
};

/** Arma el detalle completo que se guarda en el log del paso. */
export function buildStepFailure(input: BuildFailureInput): StepFailureDetail {
  const errorText = (input.error ?? "").trim() || "El paso falló sin mensaje.";
  const status = httpStatusFromError(errorText);
  const parameter = failingParameter(errorText, input.stepInput);
  const provider: StepFailureProvider = {
    ...(status === undefined ? {} : { status }),
    message: providerMessage(errorText),
  };
  const service = serviceLabel(input.actionType);
  return {
    actionType: input.actionType ?? "",
    actionLabel: input.actionLabel ?? "",
    ...(service ? { service } : {}),
    attempts: Math.max(1, input.attempts ?? 1),
    // "Se puede reintentar" tiene que ser cierto para la política: un paso
    // que cobra o manda algo no se reintenta aunque el error sea pasajero.
    retryable:
      isRetryableError(errorText) &&
      !accionConEfecto(input.actionType, input.stepInput),
    ...(parameter ? { parameter } : {}),
    provider,
    business: businessFailure({
      errorText,
      actionType: input.actionType,
      actionLabel: input.actionLabel,
      parameter,
      status,
    }),
    technical: truncate(errorText, MAX_TECHNICAL),
  };
}

/** Texto para el botón "copiar error técnico": todo junto, sin recortes útiles. */
export function technicalReport(detail: StepFailureDetail): string {
  const lines = [
    `Acción: ${detail.actionType || "(sin tipo)"}${detail.actionLabel ? ` — ${detail.actionLabel}` : ""}`,
    `Intentos: ${detail.attempts}`,
  ];
  if (detail.parameter) {
    lines.push(
      `Parámetro: ${detail.parameter.key}${detail.parameter.value ? ` = ${detail.parameter.value}` : ""}`
    );
  }
  if (detail.provider) {
    lines.push(
      `Respuesta del servicio${detail.provider.status ? ` (HTTP ${detail.provider.status})` : ""}: ${detail.provider.message}`
    );
  }
  lines.push("", "Error completo:", detail.technical);
  return lines.join("\n");
}
