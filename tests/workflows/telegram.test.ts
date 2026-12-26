// Telegram: verificación del secreto, normalización del mensaje entrante y
// armado del envío. Todo con fetch simulado: no se llama a la API real.

import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSendMessage,
  buildSetWebhook,
  normalizeChatId,
  redactToken,
} from "../../plugins/telegram/api";
import { telegramWebhook } from "../../plugins/telegram/webhook";

const SECRET = "s3cr3t-para-el-webhook";

function request(body: unknown, secret?: string | null) {
  const headers = new Headers();
  if (secret !== null && secret !== undefined) {
    headers.set("x-telegram-bot-api-secret-token", secret);
  }
  return {
    headers,
    rawBody: typeof body === "string" ? body : JSON.stringify(body),
    query: new URLSearchParams(),
  };
}

const update = {
  update_id: 741852,
  message: {
    message_id: 55,
    date: 1_787_000_000,
    text: "gasté 12 lucas en el super",
    chat: { id: -1001234567890, type: "supergroup", title: "Gastos" },
    from: { id: 42, is_bot: false, first_name: "Ana", last_name: "Pérez", username: "anap" },
  },
};

test("sin secreto configurado no se acepta ninguna entrega", () => {
  const reason = telegramWebhook.verify(request(update, SECRET), {}, {});
  assert.equal(reason, "webhook secret not configured");
});

test("el secreto tiene que coincidir exacto", () => {
  assert.equal(
    telegramWebhook.verify(request(update, SECRET), {}, { webhookSecret: SECRET }),
    null
  );
  assert.equal(
    telegramWebhook.verify(request(update, "otro"), {}, { webhookSecret: SECRET }),
    "secret mismatch"
  );
  // Sin header tampoco pasa.
  assert.equal(
    telegramWebhook.verify(request(update, null), {}, { webhookSecret: SECRET }),
    "secret mismatch"
  );
});

test("un mensaje de texto se normaliza con chat, autor y fecha", () => {
  const [event] = telegramWebhook.parse(request(update), {}, {});
  assert.equal(event.externalId, "tg:741852");
  assert.equal(event.trigger, "incoming-message");
  assert.equal(event.data.chatId, "-1001234567890");
  assert.equal(event.data.text, "gasté 12 lucas en el super");
  assert.equal(event.data.type, "text");
  assert.equal(event.data.fromName, "Ana Pérez");
  assert.equal(event.data.username, "anap");
  assert.equal(event.data.chatType, "supergroup");
  assert.equal(
    event.data.receivedAt,
    new Date(1_787_000_000 * 1000).toISOString()
  );
});

test("una foto usa el pie como texto y se marca como foto", () => {
  const [event] = telegramWebhook.parse(
    request({
      update_id: 9,
      message: {
        message_id: 1,
        date: 1_787_000_000,
        caption: "12 lucas del super",
        chat: { id: 7, type: "private" },
        from: { id: 42, first_name: "Ana" },
        photo: [{ file_id: "x" }],
      },
    }),
    {},
    {}
  );
  assert.equal(event.data.text, "12 lucas del super");
  assert.equal(event.data.type, "photo");
});

test("se ignoran los mensajes de otros bots y los avisos sin mensaje", () => {
  assert.deepEqual(
    telegramWebhook.parse(
      request({
        update_id: 1,
        message: {
          message_id: 1,
          chat: { id: 7 },
          from: { id: 9, is_bot: true, first_name: "Otro bot" },
          text: "hola",
        },
      }),
      {},
      {}
    ),
    []
  );
  assert.deepEqual(
    telegramWebhook.parse(request({ update_id: 2 }), {}, {}),
    []
  );
  // Un cuerpo que no es JSON no rompe el receptor.
  assert.deepEqual(telegramWebhook.parse(request("no es json"), {}, {}), []);
});

test("el chat se limpia y el token nunca queda en un mensaje de error", () => {
  assert.equal(normalizeChatId("  -100123  "), "-100123");
  assert.equal(normalizeChatId(undefined), "");
  assert.equal(normalizeChatId(12345), "12345");
  assert.equal(
    redactToken("falló https://api.telegram.org/bot123:ABC/sendMessage", "123:ABC"),
    "falló https://api.telegram.org/bot[token]/sendMessage"
  );
});

test("el envío arma el cuerpo de sendMessage y rechaza lo que Telegram no acepta", () => {
  const ok = buildSendMessage({ chatId: " 123 ", text: "  Listo: $12.000  " });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.body, {
      chat_id: "123",
      text: "Listo: $12.000",
      disable_web_page_preview: true,
    });
  }

  assert.equal(buildSendMessage({ chatId: "", text: "hola" }).ok, false);
  assert.equal(buildSendMessage({ chatId: "1", text: "   " }).ok, false);
  assert.equal(
    buildSendMessage({ chatId: "1", text: "x".repeat(4097) }).ok,
    false
  );
});

test("setWebhook apunta a la conexión y lleva el secreto", () => {
  assert.deepEqual(
    buildSetWebhook({
      origin: "https://active-clone.vercel.app",
      integrationId: "intg-1",
      secret: SECRET,
    }),
    {
      url: "https://active-clone.vercel.app/api/integrations/webhooks/telegram/intg-1",
      secret_token: SECRET,
      allowed_updates: ["message"],
      drop_pending_updates: true,
    }
  );
});
