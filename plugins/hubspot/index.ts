import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { HubspotIcon } from "./icon";

const hubspotPlugin: IntegrationPlugin = {
  type: "hubspot",
  label: "HubSpot",
  description: "Crea contactos en HubSpot y buscalos por email",

  icon: HubspotIcon,

  formFields: [
    {
      id: "token",
      label: "Private app token",
      type: "password",
      placeholder: "pat-...",
      configKey: "token",
      envVar: "HUBSPOT_TOKEN",
      helpText:
        "Se genera en HubSpot, Settings, Integrations, Private Apps, con los scopes de contactos (read y write).",
      helpLink: {
        text: "app.hubspot.com/private-apps",
        url: "https://app.hubspot.com/private-apps",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testHubspot } = await import("./test");
      return testHubspot;
    },
  },

  actions: [
    {
      slug: "create-contact",
      label: "Crear contacto",
      description:
        "Crea un contacto con email, nombre, apellido y telefono. Si el email ya existe, HubSpot lo rechaza.",
      category: "HubSpot",
      stepFunction: "createContactStep",
      stepImportPath: "create-contact",
      outputFields: [
        { field: "id", description: "ID del contacto" },
        { field: "email", description: "Email" },
      ],
      configFields: [
        { key: "email", label: "Email", type: "template-input", placeholder: "{{Leer pedido.customerEmail}}", required: true },
        { key: "firstName", label: "Nombre", type: "template-input" },
        { key: "lastName", label: "Apellido", type: "template-input" },
        { key: "phone", label: "Telefono", type: "template-input" },
      ],
    },
    {
      slug: "search-contacts",
      label: "Buscar contactos",
      description: "Busca contactos por email o trae los ultimos.",
      category: "HubSpot",
      stepFunction: "searchContactsStep",
      stepImportPath: "search-contacts",
      outputFields: [
        { field: "contacts", description: "Contactos (id, email, nombre, telefono)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        { key: "email", label: "Email", type: "template-input", hint: "Vacio trae los ultimos contactos." },
        { key: "limit", label: "Cantidad (max 100)", type: "template-input", placeholder: "10" },
      ],
    },
  ],
};

registerIntegration(hubspotPlugin);
export default hubspotPlugin;
