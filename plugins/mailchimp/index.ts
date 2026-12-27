import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { MailchimpIcon } from "./icon";

const mailchimpPlugin: IntegrationPlugin = {
  type: "mailchimp",
  label: "Mailchimp",
  description: "Suma contactos a tus audiencias de Mailchimp y listalos",

  icon: MailchimpIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "xxxxxxxxxxxxxxxxxxxxxxxxxxxx-us10",
      configKey: "apiKey",
      envVar: "MAILCHIMP_API_KEY",
      helpText:
        "Sale en Mailchimp, Account, Extras, API keys. El sufijo (-us10) indica el datacenter y es parte de la clave.",
      helpLink: {
        text: "admin.mailchimp.com/account/api",
        url: "https://admin.mailchimp.com/account/api/",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testMailchimp } = await import("./test");
      return testMailchimp;
    },
  },

  actions: [
    {
      slug: "add-member",
      label: "Sumar contacto",
      description:
        "Suma un contacto a una audiencia. Si ya existe, Mailchimp lo rechaza: no pisa el estado de un contacto existente.",
      category: "Mailchimp",
      stepFunction: "addMemberStep",
      stepImportPath: "add-member",
      outputFields: [
        { field: "id", description: "ID del contacto" },
        { field: "email", description: "Email" },
        { field: "status", description: "Estado con el que quedo" },
      ],
      configFields: [
        {
          key: "listId",
          label: "ID de la audiencia",
          type: "template-input",
          placeholder: "Sale en Settings, Audience name and defaults",
          required: true,
        },
        { key: "email", label: "Email", type: "template-input", placeholder: "{{Leer pedido.customerEmail}}", required: true },
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "subscribed", label: "Suscrito" },
            { value: "pending", label: "Pendiente de confirmar" },
            { value: "transactional", label: "Solo transaccional" },
          ],
          defaultValue: "subscribed",
        },
        { key: "firstName", label: "Nombre", type: "template-input" },
        { key: "lastName", label: "Apellido", type: "template-input" },
      ],
    },
    {
      slug: "list-members",
      label: "Listar contactos",
      description: "Lista los contactos de una audiencia, con filtro por estado.",
      category: "Mailchimp",
      stepFunction: "listMembersStep",
      stepImportPath: "list-members",
      outputFields: [
        { field: "members", description: "Contactos (id, email, status, nombre)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        { key: "listId", label: "ID de la audiencia", type: "template-input", required: true },
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "", label: "Todos" },
            { value: "subscribed", label: "Suscritos" },
            { value: "unsubscribed", label: "Desuscriptos" },
            { value: "pending", label: "Pendientes" },
          ],
          defaultValue: "",
        },
        { key: "count", label: "Cantidad (max 1000)", type: "template-input", placeholder: "25" },
      ],
    },
  ],
};

registerIntegration(mailchimpPlugin);
export default mailchimpPlugin;
