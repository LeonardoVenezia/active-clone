import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { KommoIcon } from "./icon";

const textField = (
  key: string,
  label: string,
  placeholder: string,
  extra: Record<string, unknown> = {}
) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...extra,
});

const kommoPlugin: IntegrationPlugin = {
  type: "kommo",
  label: "Kommo",
  description: "CRM de ventas por WhatsApp e Instagram en LatAm",

  icon: KommoIcon,

  formFields: [
    {
      id: "subdomain",
      label: "Subdominio",
      type: "text",
      placeholder: "miempresa",
      configKey: "subdomain",
      envVar: "KOMMO_SUBDOMAIN",
      helpText: "Lo que va antes de .kommo.com en la dirección de tu cuenta.",
      helpLink: { text: "developers.kommo.com", url: "https://developers.kommo.com/docs/long-lived-token" },
    },
    {
      id: "token",
      label: "Token de integración privada",
      type: "password",
      placeholder: "Token long-lived",
      configKey: "token",
      envVar: "KOMMO_TOKEN",
      helpText: "En Kommo: Settings > Integrations > crear integración privada > Keys and scopes > generar token.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testKommo } = await import("./test");
      return testKommo;
    },
  },

  actions: [
    {
      slug: "create-contact",
      label: "Create Contact",
      description: "Crea un contacto en Kommo",
      category: "Kommo",
      stepFunction: "createContactStep",
      stepImportPath: "create-contact",
      outputFields: [
        { field: "contactId", description: "ID del contacto creado" },
        { field: "name", description: "Nombre del contacto" },
      ],
      configFields: [
        textField("name", "Nombre", "Ana Pérez", { required: true }),
        textField("email", "Email", "ana@correo.com"),
        textField("phone", "Teléfono", "+51999888777"),
        textField("position", "Cargo", "Gerente de compras"),
      ],
    },
    {
      slug: "create-lead",
      label: "Create Lead",
      description: "Crea un lead (oportunidad) en Kommo",
      category: "Kommo",
      stepFunction: "createLeadStep",
      stepImportPath: "create-lead",
      outputFields: [
        { field: "leadId", description: "ID del lead creado" },
        { field: "name", description: "Nombre del lead" },
      ],
      configFields: [
        textField("name", "Nombre del lead", "Compra mayorista - Ana Pérez", { required: true }),
        textField("price", "Monto", "1500"),
        textField("contactId", "ID del contacto", "{{Create Contact.contactId}}"),
        {
          type: "group",
          label: "Opciones avanzadas",
          defaultExpanded: false,
          fields: [
            textField("pipelineId", "ID del embudo", "1234567"),
            textField("statusId", "ID de la etapa", "12345678"),
          ],
        },
      ],
    },
    {
      slug: "list-leads",
      label: "List Leads",
      description: "Lista leads, con filtros opcionales por etapa o texto",
      category: "Kommo",
      stepFunction: "listLeadsStep",
      stepImportPath: "list-leads",
      outputFields: [
        { field: "count", description: "Cantidad de leads en la página" },
        { field: "leads", description: "Leads" },
      ],
      configFields: [
        textField("limit", "Cantidad (máx. 250)", "50"),
        textField("page", "Página", "1"),
        textField("statusId", "ID de la etapa", "12345678"),
        textField("query", "Buscar texto", "presupuesto"),
      ],
    },
    {
      slug: "add-note",
      label: "Add Note",
      description: "Agrega una nota a un lead",
      category: "Kommo",
      stepFunction: "addNoteStep",
      stepImportPath: "add-note",
      outputFields: [
        { field: "noteId", description: "ID de la nota creada" },
        { field: "leadId", description: "ID del lead" },
      ],
      configFields: [
        textField("leadId", "ID del lead", "{{Create Lead.leadId}}", { required: true }),
        {
          key: "text",
          label: "Nota",
          type: "template-textarea",
          placeholder: "Llamado el 27/12, pidió cotización",
          example: "Llamado el 27/12, pidió cotización",
          required: true,
          rows: 3,
        },
      ],
    },
  ],
};

registerIntegration(kommoPlugin);

export default kommoPlugin;
