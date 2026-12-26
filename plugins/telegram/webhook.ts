import { timingSafeEqual } from "node:crypto";
import type {
  IntegrationWebhookEvent,
  IntegrationWebhookHandler,
} from "../registry";

// Telegram no firma los avisos: al registrar el webhook (setWebhook) se manda
// un secret_token propio y Telegram lo devuelve en cada entrega en el header
// X-Telegram-Bot-Api-Secret-Token. Sin ese header la entrega se rechaza.
// Formato de los avisos: https://core.telegram.org/bots/api#update

type TelegramUser = {
  id?: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
};

type TelegramMessage = {
  message_id?: number;
  date?: number;
  text?: string;
  caption?: string;
  chat?: { id?: number; type?: string; title?: string };
  from?: TelegramUser;
  photo?: unknown;
  document?: unknown;
  voice?: unknown;
  audio?: unknown;
  video?: unknown;
  video_note?: unknown;
  sticker?: unknown;
  location?: unknown;
  contact?: unknown;
};

type TelegramUpdate = {
  update_id?: number;
  message?: TelegramMessage;
};

function secretMatches(received: string | null, expected: string): boolean {
  if (!received) {
    return false;
  }
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/** Tipo de mensaje en palabras, para que el flujo pueda decidir sin mirar el crudo. */
function messageType(message: TelegramMessage): string {
  if (message.text !== undefined) {
    return "text";
  }
  if (message.photo) {
    return "photo";
  }
  if (message.document) {
    return "document";
  }
  if (message.voice) {
    return "voice";
  }
  if (message.audio) {
    return "audio";
  }
  if (message.video) {
    return "video";
  }
  if (message.video_note) {
    return "video_note";
  }
  if (message.sticker) {
    return "sticker";
  }
  if (message.location) {
    return "location";
  }
  if (message.contact) {
    return "contact";
  }
  return "other";
}

function displayName(user: TelegramUser | undefined): string {
  if (!user) {
    return "";
  }
  return [user.first_name, user.last_name]
    .filter((part) => !!part && part.trim() !== "")
    .join(" ")
    .trim();
}

function toIso(unixSeconds?: number): string {
  return typeof unixSeconds === "number" && unixSeconds > 0
    ? new Date(unixSeconds * 1000).toISOString()
    : "";
}

export const telegramWebhook: IntegrationWebhookHandler = {
  verify(_request, _credentials, config) {
    const expected = config?.webhookSecret;
    if (!expected) {
      // Sin secreto configurado no se acepta nada: cualquiera con la URL podría
      // disparar los workflows del dueño.
      return "webhook secret not configured";
    }
    const received = _request.headers.get("x-telegram-bot-api-secret-token");
    if (!secretMatches(received, expected)) {
      return "secret mismatch";
    }
    return null;
  },

  parse(request) {
    let body: TelegramUpdate;
    try {
      body = JSON.parse(request.rawBody) as TelegramUpdate;
    } catch {
      return [];
    }
    const message = body.message;
    if (!message?.chat?.id) {
      return [];
    }
    // Los mensajes de otros bots se ignoran: evita que dos bots se contesten solos.
    if (message.from?.is_bot) {
      return [];
    }

    const type = messageType(message);
    const event: IntegrationWebhookEvent = {
      // Telegram reintenta la misma entrega con el mismo update_id.
      externalId: `tg:${body.update_id ?? message.message_id ?? ""}`,
      trigger: "incoming-message",
      data: {
        updateId: body.update_id ?? "",
        messageId: message.message_id ?? "",
        chatId: String(message.chat.id),
        chatType: message.chat.type ?? "",
        chatTitle: message.chat.title ?? "",
        fromId: message.from?.id ?? "",
        fromName: displayName(message.from),
        username: message.from?.username ?? "",
        type,
        text: message.text ?? message.caption ?? "",
        receivedAt: toIso(message.date),
      },
    };
    return [event];
  },
};
