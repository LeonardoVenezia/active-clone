import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { NubefactIcon } from "./icon";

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

const documentTypeField = {
  key: "documentType",
  label: "Tipo de comprobante",
  type: "select" as const,
  options: [
    { value: "1", label: "1 Factura" },
    { value: "2", label: "2 Boleta" },
    { value: "3", label: "3 Nota de crédito" },
    { value: "4", label: "4 Nota de débito" },
  ],
  defaultValue: "1",
};

const nubefactPlugin: IntegrationPlugin = {
  type: "nubefact",
  label: "Nubefact",
  description: "Comprobantes electrónicos SUNAT en Perú",

  icon: NubefactIcon,

  formFields: [
    {
      id: "ruta",
      label: "RUTA",
      type: "text",
      placeholder: "https://api.nubefact.com/api/v1/xxxxxxxx-xxxx-xxxx",
      configKey: "ruta",
      envVar: "NUBEFACT_RUTA",
      helpText: "En Nubefact: Configuración > API (Integración). Cada cuenta tiene su RUTA.",
      helpLink: { text: "nubefact.com", url: "https://www.nubefact.com/integracion" },
    },
    {
      id: "token",
      label: "TOKEN",
      type: "password",
      placeholder: "Token de la cuenta",
      configKey: "token",
      envVar: "NUBEFACT_TOKEN",
      helpText: "Se genera junto con la RUTA. Va en el header Authorization, sin 'Bearer'.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testNubefact } = await import("./test");
      return testNubefact;
    },
  },

  actions: [
    {
      slug: "create-invoice",
      label: "Create Invoice",
      description: "Emite una factura, boleta o nota (una línea) y la manda a SUNAT",
      category: "Nubefact",
      stepFunction: "createInvoiceStep",
      stepImportPath: "create-invoice",
      outputFields: [
        { field: "serie", description: "Serie del comprobante" },
        { field: "numero", description: "Número del comprobante" },
        { field: "enlacePdf", description: "Link al PDF" },
        { field: "enlaceXml", description: "Link al XML" },
        { field: "aceptadaPorSunat", description: "Si SUNAT aceptó el comprobante" },
      ],
      configFields: [
        documentTypeField,
        textField("serie", "Serie", "FFF1", { required: true }),
        textField("numero", "Número", "1", { required: true }),
        {
          key: "clientDocType",
          label: "Tipo de documento del cliente",
          type: "select",
          options: [
            { value: "6", label: "6 RUC" },
            { value: "1", label: "1 DNI" },
            { value: "4", label: "4 Carné de extranjería" },
            { value: "7", label: "7 Pasaporte" },
            { value: "0", label: "0 Doc. no domiciliado" },
          ],
          defaultValue: "6",
        },
        textField("clientDocNumber", "Documento del cliente", "20600695771", { required: true }),
        textField("clientName", "Nombre o razón social", "EMPRESA EJEMPLO SAC", { required: true }),
        textField("clientAddress", "Dirección del cliente", "AV. EJEMPLO 123 - LIMA - LIMA"),
        textField("clientEmail", "Email del cliente", "cliente@correo.com"),
        textField("description", "Descripción del ítem", "Servicio de diseño", { required: true }),
        textField("quantity", "Cantidad", "1", { required: true }),
        textField("unitPrice", "Precio unitario (con IGV)", "118.00", { required: true }),
        textField("taxRate", "IGV (%)", "18"),
        textField("unit", "Unidad de medida", "NIU"),
        textField("productCode", "Código del producto", "001"),
        {
          type: "group",
          label: "Opciones avanzadas",
          defaultExpanded: false,
          fields: [
            textField("issueDate", "Fecha de emisión (dd-mm-aaaa)", "27-12-2026"),
            {
              key: "currency",
              label: "Moneda",
              type: "select",
              options: [
                { value: "1", label: "1 Soles" },
                { value: "2", label: "2 Dólares" },
              ],
              defaultValue: "1",
            },
          ],
        },
      ],
    },
    {
      slug: "get-invoice",
      label: "Get Invoice",
      description: "Consulta un comprobante por serie y número",
      category: "Nubefact",
      stepFunction: "getInvoiceStep",
      stepImportPath: "get-invoice",
      outputFields: [{ field: "invoice", description: "Comprobante completo (estado SUNAT, totales, enlaces)" }],
      configFields: [
        documentTypeField,
        textField("serie", "Serie", "FFF1", { required: true }),
        textField("numero", "Número", "1", { required: true }),
      ],
    },
    {
      slug: "cancel-invoice",
      label: "Cancel Invoice",
      description: "Anula un comprobante ante SUNAT",
      category: "Nubefact",
      stepFunction: "cancelInvoiceStep",
      stepImportPath: "cancel-invoice",
      outputFields: [
        { field: "serie", description: "Serie anulada" },
        { field: "numero", description: "Número anulado" },
        { field: "aceptadaPorSunat", description: "Si SUNAT aceptó la anulación" },
      ],
      configFields: [
        documentTypeField,
        textField("serie", "Serie", "FFF1", { required: true }),
        textField("numero", "Número", "1", { required: true }),
        textField("motive", "Motivo", "ERROR DEL SISTEMA"),
      ],
    },
  ],
};

registerIntegration(nubefactPlugin);

export default nubefactPlugin;
