import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { KlaviyoIcon } from "./icon";

const klaviyoPlugin: IntegrationPlugin = {
  type: "klaviyo",
  label: "Klaviyo",
  description:
    "Guarda perfiles y registra eventos de pedido en Klaviyo, que es lo que dispara sus flujos",

  icon: KlaviyoIcon,

  formFields: [
    {
      id: "apiKey",
      label: "Private API key",
      type: "password",
      placeholder: "pk_...",
      configKey: "apiKey",
      envVar: "KLAVIYO_API_KEY",
      helpText:
        "Se crea en Klaviyo, Settings, API keys, Create private API key, con scopes de perfiles y eventos.",
      helpLink: {
        text: "klaviyo.com/account/api-keys",
        url: "https://www.klaviyo.com/account/api-keys",
      },
    },
    {
      id: "revision",
      label: "Version de la API",
      type: "text",
      placeholder: "2024-10-15",
      configKey: "revision",
      envVar: "KLAVIYO_REVISION",
      helpText:
        "Klaviyo versiona por fecha. Si la version vence, se cambia aca sin tocar codigo.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testKlaviyo } = await import("./test");
      return testKlaviyo;
    },
  },

  actions: [
    {
      slug: "add-profile",
      label: "Guardar perfil",
      description:
        "Crea o actualiza un perfil con email, nombre y propiedades propias.",
      category: "Klaviyo",
      stepFunction: "addProfileStep",
      stepImportPath: "add-profile",
      outputFields: [
        { field: "id", description: "ID del perfil" },
        { field: "email", description: "Email" },
      ],
      configFields: [
        { key: "email", label: "Email", type: "template-input", placeholder: "{{Leer pedido.customerEmail}}", required: true },
        { key: "firstName", label: "Nombre", type: "template-input" },
        { key: "lastName", label: "Apellido", type: "template-input" },
        {
          key: "properties",
          label: "Propiedades (JSON)",
          type: "template-textarea",
          rows: 4,
          hint: 'Ejemplo: {"ciudad": "Rosario", "talle": "M"}',
        },
      ],
    },
    {
      slug: "track-event",
      label: "Registrar evento",
      description:
        "Registra un evento para un perfil (por ejemplo Pedido creado). Es lo que dispara los flujos de Klaviyo.",
      category: "Klaviyo",
      stepFunction: "trackEventStep",
      stepImportPath: "track-event",
      outputFields: [
        { field: "metric", description: "Nombre del evento" },
        { field: "email", description: "Perfil" },
      ],
      configFields: [
        { key: "metric", label: "Evento", type: "template-input", placeholder: "Pedido creado", required: true },
        { key: "email", label: "Email del perfil", type: "template-input", required: true },
        {
          key: "properties",
          label: "Propiedades (JSON)",
          type: "template-textarea",
          rows: 4,
          hint: 'Ejemplo: {"pedido": "1234", "total": 19900}',
        },
      ],
    },
  ],
};

registerIntegration(klaviyoPlugin);
export default klaviyoPlugin;
