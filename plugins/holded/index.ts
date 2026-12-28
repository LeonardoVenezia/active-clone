import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { HoldedIcon } from "./icon";

const text = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const holdedPlugin: IntegrationPlugin = {
  type: "holded",
  label: "Holded",
  description:
    "Facturacion y contabilidad de Holded (España): crear facturas de venta y consultar las que hay",
  icon: HoldedIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "clave de API de Holded",
      configKey: "apiKey",
      envVar: "HOLDED_API_KEY",
      helpText:
        "Sale en Holded, en Ajustes > Desarrolladores. Necesita el scope de escritura de ventas para facturar.",
      helpLink: {
        text: "developers.holded.com",
        url: "https://developers.holded.com",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testHolded } = await import("./test");
      return testHolded;
    },
  },

  actions: [
    {
      slug: "create-invoice",
      label: "Crear factura",
      description:
        "Crea una factura de venta para un contacto que ya existe en Holded. Si no mandas fecha, Holded usa la de hoy.",
      category: "Holded",
      stepFunction: "createInvoiceStep",
      stepImportPath: "create-invoice",
      outputFields: [
        { field: "id", description: "Id de la factura" },
        { field: "number", description: "Numero" },
        { field: "total", description: "Total" },
      ],
      configFields: [
        text("contactId", "Contacto (contact_id)", "5f3a...", true),
        {
          key: "itemsJson",
          label: "Lineas (JSON)",
          type: "template-textarea" as const,
          placeholder: '[{"name":"Buzo","units":1,"price":45.99}]',
          rows: 4,
          required: true,
        },
        text("date", "Fecha (yyyy-MM-dd)", "2026-12-27"),
        text("dueDate", "Vencimiento (yyyy-MM-dd)", "2027-01-26"),
        text("description", "Descripcion", "Pedido 1042"),
        text("currency", "Moneda", "EUR"),
        {
          key: "notes",
          label: "Notas internas",
          type: "template-textarea" as const,
          placeholder: "Opcional, solo las ve tu equipo",
          rows: 2,
        },
      ],
    },
    {
      slug: "list-invoices",
      label: "Listar facturas",
      description:
        "Trae las facturas de venta de Holded con numero, contacto, fecha y total.",
      category: "Holded",
      stepFunction: "listInvoicesStep",
      stepImportPath: "list-invoices",
      outputFields: [
        { field: "invoices", description: "Facturas (id, number, contactName, date, total)" },
        { field: "count", description: "Cuantas volvieron" },
      ],
      configFields: [text("limit", "Cuantas traer", "25")],
    },
  ],
};

registerIntegration(holdedPlugin);
export default holdedPlugin;
