import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { BrevoIcon } from "./icon";

const brevoPlugin: IntegrationPlugin = {
  type: "brevo",
  label: "Brevo",
  description:
    "Manda mails transaccionales y guarda contactos en tus listas de Brevo",

  icon: BrevoIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key v3",
      type: "password",
      placeholder: "xkeysib-...",
      configKey: "apiKey",
      envVar: "BREVO_API_KEY",
      helpText:
        "Se crea en Brevo, Configuracion, Claves API, con permiso de envio y contactos.",
      helpLink: {
        text: "app.brevo.com/settings/keys/api",
        url: "https://app.brevo.com/settings/keys/api",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testBrevo } = await import("./test");
      return testBrevo;
    },
  },

  actions: [
    {
      slug: "send-email",
      label: "Enviar mail",
      description:
        "Manda un mail transaccional (confirmacion de pedido, aviso de envio) a uno o varios destinatarios.",
      category: "Brevo",
      stepFunction: "sendEmailStep",
      stepImportPath: "send-email",
      outputFields: [
        { field: "messageId", description: "ID del mensaje en Brevo" },
        { field: "recipients", description: "Cuantos destinatarios" },
      ],
      configFields: [
        {
          key: "to",
          label: "Para",
          type: "template-input",
          placeholder: "ana@correo.com, luis@correo.com",
          hint: "Emails separados por coma. Acepta Nombre <mail>.",
          required: true,
        },
        { key: "subject", label: "Asunto", type: "template-input", required: true },
        { key: "html", label: "Cuerpo HTML", type: "template-textarea", rows: 8 },
        { key: "text", label: "Cuerpo texto", type: "template-textarea", rows: 4 },
        {
          key: "senderEmail",
          label: "Remitente (email)",
          type: "template-input",
          placeholder: "pedidos@mitienda.com",
          hint: "Tiene que estar validado en Brevo.",
        },
        { key: "senderName", label: "Remitente (nombre)", type: "template-input", placeholder: "Mi Tienda" },
        { key: "replyTo", label: "Responder a", type: "template-input", placeholder: "hola@mitienda.com" },
      ],
    },
    {
      slug: "add-contact",
      label: "Guardar contacto",
      description:
        "Crea o actualiza un contacto y lo suma a las listas que indiques.",
      category: "Brevo",
      stepFunction: "addContactStep",
      stepImportPath: "add-contact",
      outputFields: [
        { field: "id", description: "ID del contacto" },
        { field: "email", description: "Email normalizado" },
        { field: "lists", description: "Listas a las que se sumo" },
      ],
      configFields: [
        { key: "email", label: "Email", type: "template-input", placeholder: "{{Leer pedido.customerEmail}}", required: true },
        { key: "name", label: "Nombre", type: "template-input", placeholder: "{{Leer pedido.customerName}}" },
        {
          key: "lists",
          label: "Listas (IDs)",
          type: "template-input",
          placeholder: "3, 7",
          hint: "Los IDs salen de Brevo, Contactos, Listas.",
        },
        {
          key: "attributes",
          label: "Atributos (JSON)",
          type: "template-textarea",
          rows: 3,
          hint: 'Ejemplo: {"CIUDAD": "Rosario", "PEDIDOS": 3}',
        },
      ],
    },
  ],
};

registerIntegration(brevoPlugin);
export default brevoPlugin;
