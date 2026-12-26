import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { TelegramIcon } from "./icon";

const telegramPlugin: IntegrationPlugin = {
  type: "telegram",
  label: "Telegram",
  description:
    "Recibí y respondé mensajes con un bot de Telegram. La API del bot es gratis y no cobra por mensaje.",

  icon: TelegramIcon,

  formFields: [
    {
      id: "botToken",
      label: "Token del bot",
      type: "password",
      placeholder: "123456789:AAH...",
      configKey: "botToken",
      envVar: "TELEGRAM_BOT_TOKEN",
      helpText:
        "Lo entrega @BotFather en Telegram al crear el bot (con /newbot). El webhook se registra solo al guardar la conexión.",
      helpLink: {
        text: "@BotFather",
        url: "https://t.me/BotFather",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testTelegram } = await import("./test");
      return testTelegram;
    },
  },

  triggers: [
    {
      slug: "incoming-message",
      label: "Mensaje entrante",
      description: "Alguien le escribió al bot.",
      category: "Telegram",
      configFields: [],
      outputFields: [
        { field: "chatId", description: "Chat al que responder" },
        { field: "text", description: "Texto del mensaje (o su pie)" },
        { field: "type", description: "text, photo, document, voice..." },
        { field: "fromId", description: "ID de quien escribió" },
        { field: "fromName", description: "Nombre de quien escribió" },
        { field: "username", description: "Usuario de Telegram, sin @" },
        { field: "chatType", description: "private, group, supergroup o channel" },
        { field: "messageId", description: "ID del mensaje" },
        { field: "receivedAt", description: "Cuándo se envió" },
      ],
    },
  ],

  webhook: {},

  actions: [
    {
      slug: "send-message",
      label: "Enviar mensaje",
      description: "Responde en un chat de Telegram con texto plano",
      category: "Telegram",
      stepFunction: "sendMessageStep",
      stepImportPath: "send-message",
      outputFields: [
        { field: "messageId", description: "ID del mensaje enviado" },
        { field: "chatId", description: "Chat al que se envió" },
      ],
      configFields: [
        {
          key: "chatId",
          label: "Chat",
          type: "template-input",
          placeholder: "{{Trigger.chatId}}",
          example: "{{@trigger-1:Mensaje de Telegram.chatId}}",
          required: true,
        },
        {
          key: "text",
          label: "Mensaje",
          type: "template-textarea",
          placeholder: "Listo: anoté tu gasto.",
          example: "Listo: anoté $12.000 en supermercado.",
          rows: 3,
          required: true,
        },
      ],
    },
  ],
};

// Auto-register on import
registerIntegration(telegramPlugin);

export default telegramPlugin;
