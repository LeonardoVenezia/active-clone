import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { FacturamaIcon } from "./icon";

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

const facturamaPlugin: IntegrationPlugin = {
  type: "facturama",
  label: "Facturama",
  description: "Facturación electrónica CFDI 4.0 en México",

  icon: FacturamaIcon,

  formFields: [
    {
      id: "user",
      label: "Usuario",
      type: "text",
      placeholder: "usuario@correo.com",
      configKey: "user",
      envVar: "FACTURAMA_USER",
      helpText: "El mismo usuario con el que entrás al portal de Facturama.",
      helpLink: { text: "dev.facturama.mx", url: "https://dev.facturama.mx/" },
    },
    {
      id: "password",
      label: "Contraseña",
      type: "password",
      placeholder: "Contraseña del portal",
      configKey: "password",
      envVar: "FACTURAMA_PASSWORD",
      helpText: "La API usa las mismas credenciales del portal, sin API key aparte.",
    },
    {
      id: "environment",
      label: "Ambiente",
      type: "text",
      placeholder: "sandbox",
      configKey: "environment",
      envVar: "FACTURAMA_ENVIRONMENT",
      helpText: "sandbox (pruebas, sin validez fiscal) o production (CFDI reales ante el SAT).",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testFacturama } = await import("./test");
      return testFacturama;
    },
  },

  actions: [
    {
      slug: "create-invoice",
      label: "Create Invoice",
      description: "Timbra un CFDI 4.0 de ingreso (una línea) y devuelve su UUID",
      category: "Facturama",
      stepFunction: "createInvoiceStep",
      stepImportPath: "create-invoice",
      outputFields: [
        { field: "id", description: "ID del CFDI en Facturama (para cancelar o descargar)" },
        { field: "uuid", description: "Folio fiscal (UUID) ante el SAT" },
        { field: "serie", description: "Serie del comprobante" },
        { field: "folio", description: "Folio del comprobante" },
        { field: "total", description: "Total del comprobante" },
      ],
      configFields: [
        {
          key: "receiverRfc",
          label: "RFC del receptor",
          type: "template-input",
          placeholder: "XAXX010101000",
          example: "XAXX010101000",
          required: true,
          hint: "12 o 13 caracteres; XAXX010101000 es público en general",
        },
        {
          key: "receiverName",
          label: "Nombre o razón social del receptor",
          type: "template-input",
          placeholder: "VENTA PUBLICO EN GENERAL",
          example: "VENTA PUBLICO EN GENERAL",
          required: true,
          hint: "Mayúsculas, sin régimen societario",
        },
        {
          key: "taxZipCode",
          label: "Código postal fiscal del receptor",
          type: "template-input",
          placeholder: "78000",
          example: "78000",
          required: true,
        },
        {
          key: "cfdiUse",
          label: "Uso del CFDI",
          type: "select",
          options: [
            { value: "G03", label: "G03 Gastos en general" },
            { value: "G01", label: "G01 Adquisición de mercancías" },
            { value: "S01", label: "S01 Sin efectos fiscales" },
            { value: "I08", label: "I08 Otra maquinaria y equipo" },
          ],
          defaultValue: "G03",
        },
        {
          key: "fiscalRegime",
          label: "Régimen fiscal del receptor",
          type: "select",
          options: [
            { value: "616", label: "616 Sin obligaciones fiscales" },
            { value: "601", label: "601 General de ley personas morales" },
            { value: "612", label: "612 Personas físicas con actividad empresarial" },
            { value: "605", label: "605 Sueldos y salarios" },
            { value: "626", label: "626 Régimen simplificado de confianza" },
          ],
          defaultValue: "616",
        },
        {
          key: "paymentForm",
          label: "Forma de pago",
          type: "select",
          options: [
            { value: "03", label: "03 Transferencia electrónica" },
            { value: "01", label: "01 Efectivo" },
            { value: "04", label: "04 Tarjeta de crédito" },
            { value: "28", label: "28 Tarjeta de débito" },
            { value: "99", label: "99 Por definir" },
          ],
          defaultValue: "03",
        },
        {
          key: "paymentMethod",
          label: "Método de pago",
          type: "select",
          options: [
            { value: "PUE", label: "PUE Pago en una sola exhibición" },
            { value: "PPD", label: "PPD Pago en parcialidades o diferido" },
          ],
          defaultValue: "PUE",
        },
        textField("description", "Descripción del concepto", "Servicio de diseño", {
          required: true,
        }),
        textField("quantity", "Cantidad", "1", { required: true }),
        textField("unitPrice", "Precio unitario (sin IVA)", "1500.00", { required: true }),
        textField("taxRate", "Tasa de IVA", "0.16"),
        textField("productCode", "Clave de producto SAT", "01010101"),
        textField("unitCode", "Clave de unidad SAT", "E48"),
        {
          type: "group",
          label: "Opciones avanzadas",
          defaultExpanded: false,
          fields: [
            textField("folio", "Folio", "100"),
            textField("expeditionPlace", "Código postal de expedición", "78000"),
            textField("currency", "Moneda", "MXN"),
          ],
        },
      ],
    },
    {
      slug: "cancel-invoice",
      label: "Cancel Invoice",
      description: "Cancela un CFDI timbrado en Facturama",
      category: "Facturama",
      stepFunction: "cancelInvoiceStep",
      stepImportPath: "cancel-invoice",
      outputFields: [
        { field: "id", description: "ID del CFDI cancelado" },
        { field: "motive", description: "Motivo de cancelación enviado" },
      ],
      configFields: [
        textField("cfdiId", "ID del CFDI", "Y61TLX-Ls_ZJFqzjanPN1w2", { required: true }),
        {
          key: "motive",
          label: "Motivo de cancelación",
          type: "select",
          options: [
            { value: "02", label: "02 Comprobante emitido con errores sin relación" },
            { value: "01", label: "01 Comprobante emitido con errores con relación" },
            { value: "03", label: "03 No se llevó a cabo la operación" },
            { value: "04", label: "04 Operación nominativa relacionada en factura global" },
          ],
          defaultValue: "02",
        },
        textField("replacementUuid", "UUID que sustituye (sólo motivo 01)", "51990f08-5e34-4f5f-a188-bd7e23cd220a"),
      ],
    },
    {
      slug: "get-invoice",
      label: "Get Invoice",
      description: "Lee un CFDI emitido por su ID de Facturama",
      category: "Facturama",
      stepFunction: "getInvoiceStep",
      stepImportPath: "get-invoice",
      outputFields: [{ field: "cfdi", description: "CFDI completo (receptor, conceptos, impuestos, estado)" }],
      configFields: [textField("cfdiId", "ID del CFDI", "Y61TLX-Ls_ZJFqzjanPN1w2", { required: true })],
    },
    {
      slug: "download-invoice",
      label: "Download Invoice",
      description: "Descarga el PDF, XML o HTML de un CFDI (base64)",
      category: "Facturama",
      stepFunction: "downloadInvoiceStep",
      stepImportPath: "download-invoice",
      outputFields: [
        { field: "base64", description: "Archivo en base64" },
        { field: "contentType", description: "MIME type" },
        { field: "xml", description: "Contenido XML como texto (sólo formato xml)" },
      ],
      configFields: [
        textField("cfdiId", "ID del CFDI", "Y61TLX-Ls_ZJFqzjanPN1w2", { required: true }),
        {
          key: "format",
          label: "Formato",
          type: "select",
          options: [
            { value: "pdf", label: "PDF" },
            { value: "xml", label: "XML" },
            { value: "html", label: "HTML" },
          ],
          defaultValue: "pdf",
        },
      ],
    },
    {
      slug: "list-invoices",
      label: "List Invoices",
      description: "Lista los CFDI emitidos, con filtros opcionales",
      category: "Facturama",
      stepFunction: "listInvoicesStep",
      stepImportPath: "list-invoices",
      outputFields: [
        { field: "count", description: "Cantidad de CFDI en la página" },
        { field: "invoices", description: "CFDI emitidos" },
      ],
      configFields: [
        textField("page", "Página", "0"),
        textField("receiverRfc", "RFC del receptor", "XAXX010101000"),
        textField("dateStart", "Desde (YYYY-MM-DD)", "2026-12-01"),
        textField("dateEnd", "Hasta (YYYY-MM-DD)", "2026-12-31"),
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "", label: "Todos" },
            { value: "active", label: "active" },
            { value: "canceled", label: "canceled" },
          ],
          defaultValue: "",
        },
      ],
    },
  ],
};

registerIntegration(facturamaPlugin);

export default facturamaPlugin;
