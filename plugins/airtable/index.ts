import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { AirtableIcon } from "./icon";

const field = (
  key: string,
  label: string,
  placeholder: string,
  required = false
) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const airtablePlugin: IntegrationPlugin = {
  type: "airtable",
  label: "Airtable",
  description:
    "Lee, crea y actualiza registros de una base de Airtable, como si fuera una planilla con API",

  icon: AirtableIcon,

  formFields: [
    {
      id: "token",
      label: "Personal access token",
      type: "password",
      placeholder: "pat...",
      configKey: "token",
      envVar: "AIRTABLE_TOKEN",
      helpText:
        "Se crea en airtable.com/create/tokens con los scopes data.records:read y data.records:write, y despues se agrega la base al token.",
      helpLink: {
        text: "airtable.com/create/tokens",
        url: "https://airtable.com/create/tokens",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testAirtable } = await import("./test");
      return testAirtable;
    },
  },

  actions: [
    {
      slug: "list-records",
      label: "Listar registros",
      description:
        "Lista registros de una tabla, con formula de filtro y vista opcionales.",
      category: "Airtable",
      stepFunction: "listRecordsStep",
      stepImportPath: "list-records",
      outputFields: [
        { field: "records", description: "Registros (id, createdTime, fields)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        field("baseId", "ID de la base", "appXXXXXXXXXXXXXX", true),
        field("table", "Tabla", "Pedidos", true),
        {
          key: "filter",
          label: "Filtro (formula)",
          type: "template-input",
          placeholder: "{Estado}='Pendiente'",
          hint: "Formula de Airtable. Vacio trae todos.",
        },
        field("view", "Vista", "Grilla principal"),
        field("maxRecords", "Cantidad (max 100)", "25"),
      ],
    },
    {
      slug: "create-record",
      label: "Crear registro",
      description:
        "Crea un registro con los campos que pases en JSON. typecast va activo para no pelear con los tipos.",
      category: "Airtable",
      stepFunction: "createRecordStep",
      stepImportPath: "create-record",
      outputFields: [
        { field: "id", description: "ID del registro creado" },
        { field: "createdTime", description: "Cuando se creo" },
      ],
      configFields: [
        field("baseId", "ID de la base", "appXXXXXXXXXXXXXX", true),
        field("table", "Tabla", "Pedidos", true),
        {
          key: "fields",
          label: "Campos (JSON)",
          type: "template-textarea",
          rows: 6,
          placeholder: '{"Cliente": "Ana", "Total": 19900}',
          required: true,
        },
      ],
    },
    {
      slug: "update-record",
      label: "Actualizar registro",
      description: "Actualiza los campos de un registro que ya existe.",
      category: "Airtable",
      stepFunction: "updateRecordStep",
      stepImportPath: "update-record",
      outputFields: [
        { field: "id", description: "ID del registro" },
        { field: "fields", description: "Campos que quedaron" },
      ],
      configFields: [
        field("baseId", "ID de la base", "appXXXXXXXXXXXXXX", true),
        field("table", "Tabla", "Pedidos", true),
        field("recordId", "ID del registro", "{{Listar registros.records[0].id}}", true),
        {
          key: "fields",
          label: "Campos (JSON)",
          type: "template-textarea",
          rows: 5,
          placeholder: '{"Estado": "Enviado"}',
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(airtablePlugin);
export default airtablePlugin;
