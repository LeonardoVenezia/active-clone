/**
 * Cliente mínimo de la API de bots de Telegram (https://core.telegram.org/bots/api).
 * La API es gratis y no cobra por mensaje: el único costo es el servidor propio.
 * El token va en la ruta de cada llamada, así que nunca se escribe en errores ni en logs.
 */

export const TELEGRAM_API = "https://api.telegram.org";

export const NOT_CONFIGURED_ERROR =
  "Falta el token del bot de Telegram: agregalo en Conexiones, Telegram.";

export type TelegramApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

type TelegramErrorPayload = {
  ok?: boolean;
  result?: unknown;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
};

/** Saca el token de cualquier texto antes de mostrarlo o registrarlo. */
export function redactToken(text: string, token: string): string {
  if (!token) {
    return text;
  }
  return text.split(token).join("[token]");
}

function describeError(
  status: number,
  payload: TelegramErrorPayload | null
): string {
  const code = payload?.error_code ?? status;
  const description = (payload?.description ?? "").trim();
  if (code === 401) {
    return "El token del bot no es válido (Telegram respondió 401). Copialo de nuevo desde @BotFather.";
  }
  if (code === 403) {
    return `Telegram rechazó el envío: el bot no puede escribirle a ese chat${description ? ` (${description})` : ""}.`;
  }
  if (code === 429) {
    const retry = payload?.parameters?.retry_after;
    return `Telegram pidió esperar${retry ? ` ${retry} segundos` : ""} antes de volver a intentar (429).`;
  }
  if (code === 400) {
    return `Telegram rechazó el pedido: ${description || "datos inválidos (400)"}.`;
  }
  return description || `Telegram respondió ${status}.`;
}

export async function telegramFetch<T>(
  token: string,
  method: string,
  body?: Record<string, unknown>
): Promise<TelegramApiResult<T>> {
  try {
    const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const payload = (await response
      .json()
      .catch(() => null)) as TelegramErrorPayload | null;
    if (!(response.ok && payload?.ok)) {
      return {
        ok: false,
        error: redactToken(describeError(response.status, payload), token),
      };
    }
    return { ok: true, data: payload.result as T };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: redactToken(`No pudimos hablar con Telegram: ${message}`, token),
    };
  }
}

/**
 * Chat destino: número (123456789), número negativo de grupo (-100...) o
 * @usuario de un canal. Se acepta tal cual lo manda Telegram; sólo se limpia.
 */
export function normalizeChatId(value: unknown): string {
  const raw = value === undefined || value === null ? "" : String(value).trim();
  return raw.replace(/\s+/g, "");
}

export const MAX_MESSAGE_TEXT = 4096; // límite de Telegram por mensaje

export type SendMessagePayload = {
  chat_id: string;
  text: string;
  disable_web_page_preview: boolean;
};

/** Arma y valida el envío sin llamar a la red (así se puede probar). */
export function buildSendMessage(input: {
  chatId?: unknown;
  text?: unknown;
}): { ok: true; body: SendMessagePayload } | { ok: false; error: string } {
  const chatId = normalizeChatId(input.chatId);
  if (!chatId) {
    return {
      ok: false,
      error:
        "Falta el chat al que responder. Usá el chat del mensaje que disparó el flujo ({{Trigger.chatId}}).",
    };
  }
  const text = (input.text ?? "").toString().trim();
  if (!text) {
    return { ok: false, error: "El mensaje está vacío." };
  }
  if (text.length > MAX_MESSAGE_TEXT) {
    return {
      ok: false,
      error: `El mensaje tiene ${text.length} caracteres y Telegram acepta hasta ${MAX_MESSAGE_TEXT}.`,
    };
  }
  // Sin formato: el texto se manda tal cual, sin escapes de Markdown.
  return { ok: true, body: { chat_id: chatId, text, disable_web_page_preview: true } };
}

/** Cuerpo de setWebhook: dónde avisar y con qué secreto. */
export function buildSetWebhook(input: {
  origin: string;
  integrationId: string;
  secret: string;
}) {
  return {
    url: `${input.origin}/api/integrations/webhooks/telegram/${input.integrationId}`,
    secret_token: input.secret,
    // Sólo mensajes: el bot no necesita estados de entrega para disparar flujos.
    allowed_updates: ["message"],
    // Si el bot estuvo caído, no se reprocesan los mensajes viejos.
    drop_pending_updates: true,
  };
}
