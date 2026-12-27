import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { TwilioIcon } from "./icon";

const twilioPlugin: IntegrationPlugin = {
  type: "twilio",
  label: "Twilio",
  description:
    "Manda SMS y mensajes de WhatsApp con tu cuenta de Twilio y lee los enviados",

  icon: TwilioIcon,

  formFields: [
    {
      id: "accountSid",
      label: "Account SID",
      type: "text",
      placeholder: "AC...",
      configKey: "accountSid",
      envVar: "TWILIO_ACCOUNT_SID",
      helpText: "Sale en la consola de Twilio, en la pantalla de inicio de la cuenta.",
      helpLink: {
        text: "console.twilio.com",
        url: "https://console.twilio.com/",
      },
    },
    {
      id: "authToken",
      label: "Auth Token",
      type: "password",
      placeholder: "tu auth token",
      configKey: "authToken",
      envVar: "TWILIO_AUTH_TOKEN",
      helpText: "Se ve en la consola de Twilio al lado del Account SID. Se puede rotar.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testTwilio } = await import("./test");
      return testTwilio;
    },
  },

  actions: [
    {
      slug: "send-message",
      label: "Enviar SMS o WhatsApp",
      description:
        "Manda un SMS o un mensaje de WhatsApp con el numero de Twilio. Acepta una imagen o PDF por URL.",
      category: "Twilio",
      stepFunction: "sendMessageStep",
      stepImportPath: "send-message",
      outputFields: [
        { field: "sid", description: "ID del mensaje" },
        { field: "status", description: "Estado inicial (queued, sent)" },
        { field: "to", description: "Destino" },
      ],
      configFields: [
        {
          key: "channel",
          label: "Canal",
          type: "select",
          options: [
            { value: "sms", label: "SMS" },
            { value: "whatsapp", label: "WhatsApp" },
          ],
          defaultValue: "sms",
        },
        {
          key: "to",
          label: "Para",
          type: "template-input",
          placeholder: "+5491123456789",
          hint: "Con codigo de pais.",
          required: true,
        },
        {
          key: "from",
          label: "Desde",
          type: "template-input",
          placeholder: "+14155238886",
          hint: "El numero de Twilio, con codigo de pais.",
          required: true,
        },
        {
          key: "body",
          label: "Mensaje",
          type: "template-textarea",
          rows: 4,
          placeholder: "Tu pedido salio. Seguimiento: {{Leer pedido.tracking}}",
          required: true,
        },
        {
          key: "mediaUrl",
          label: "Adjunto (URL)",
          type: "template-input",
          placeholder: "https://.../etiqueta.pdf",
        },
      ],
    },
    {
      slug: "list-messages",
      label: "Listar mensajes",
      description: "Lista los ultimos mensajes de la cuenta, con filtro por destino.",
      category: "Twilio",
      stepFunction: "listMessagesStep",
      stepImportPath: "list-messages",
      outputFields: [
        { field: "messages", description: "Mensajes (sid, status, to, from, body)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        {
          key: "limit",
          label: "Cantidad (max 200)",
          type: "template-input",
          placeholder: "20",
          example: "20",
        },
        { key: "to", label: "Filtrar por destino", type: "template-input", placeholder: "+5491123456789" },
      ],
    },
  ],
};

registerIntegration(twilioPlugin);
export default twilioPlugin;
