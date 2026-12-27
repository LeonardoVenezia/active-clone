import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { SendgridIcon } from "./icon";

const sendgridPlugin: IntegrationPlugin = {
  type: "sendgrid",
  label: "SendGrid",
  description:
    "Manda mails con texto plano o con una plantilla dinamica y lista las plantillas",

  icon: SendgridIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "SG....",
      configKey: "apiKey",
      envVar: "SENDGRID_API_KEY",
      helpText:
        "Se crea en SendGrid, Settings, API Keys, con permiso Mail Send (y Template read si vas a listar plantillas).",
      helpLink: {
        text: "app.sendgrid.com/settings/api_keys",
        url: "https://app.sendgrid.com/settings/api_keys",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testSendgrid } = await import("./test");
      return testSendgrid;
    },
  },

  actions: [
    {
      slug: "send-email",
      label: "Enviar mail",
      description:
        "Manda un mail con texto plano o con una plantilla dinamica y sus datos.",
      category: "SendGrid",
      stepFunction: "sendEmailStep",
      stepImportPath: "send-email",
      outputFields: [
        { field: "recipients", description: "Cuantos destinatarios" },
        { field: "templateId", description: "Plantilla usada, si hubo" },
      ],
      configFields: [
        { key: "to", label: "Para", type: "template-input", placeholder: "ana@correo.com, luis@correo.com", required: true },
        { key: "fromEmail", label: "Remitente (email)", type: "template-input", placeholder: "pedidos@mitienda.com", required: true },
        { key: "fromName", label: "Remitente (nombre)", type: "template-input" },
        { key: "subject", label: "Asunto", type: "template-input", hint: "No hace falta si usas plantilla." },
        { key: "text", label: "Texto", type: "template-textarea", rows: 6 },
        { key: "templateId", label: "ID de plantilla", type: "template-input", placeholder: "d-..." },
        {
          key: "templateData",
          label: "Datos de la plantilla (JSON)",
          type: "template-textarea",
          rows: 4,
          hint: 'Ejemplo: {"nombre": "Ana", "pedido": "1234"}',
        },
      ],
    },
    {
      slug: "list-templates",
      label: "Listar plantillas",
      description: "Lista las plantillas dinamicas de la cuenta con su ID.",
      category: "SendGrid",
      stepFunction: "listTemplatesStep",
      stepImportPath: "list-templates",
      outputFields: [
        { field: "templates", description: "Plantillas (id, name, updatedAt)" },
        { field: "count", description: "Cuantas volvieron" },
      ],
      configFields: [],
    },
  ],
};

registerIntegration(sendgridPlugin);
export default sendgridPlugin;
