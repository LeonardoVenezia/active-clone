import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { SiigoIcon } from "./icon";

const text = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const siigoPlugin: IntegrationPlugin = {
  type: "siigo",
  label: "Siigo",
  description:
    "Facturacion electronica y catalogos de Siigo Nube (Colombia): crear y consultar facturas, listar clientes y productos",
  icon: SiigoIcon,

  formFields: [
    {
      id: "username",
      label: "Usuario",
      type: "text",
      placeholder: "usuario@empresa.com",
      configKey: "username",
      envVar: "SIIGO_USERNAME",
      helpText:
        "El usuario que se usa para entrar a Siigo Nube, no un correo aparte. Las credenciales se generan en Alianzas > Mi credencial API, y solo puede generarlas un administrador.",
      helpLink: {
        text: "siigonube.portaldeclientes.siigo.com",
        url: "https://siigonube.portaldeclientes.siigo.com/generar-credenciales-api/",
      },
    },
    {
      id: "accessKey",
      label: "Access key",
      type: "password",
      placeholder: "clave de acceso de la API",
      configKey: "accessKey",
      envVar: "SIIGO_ACCESS_KEY",
      helpText:
        "Sale junto al usuario al registrar la aplicacion en Mi credencial API. Siigo no tiene sandbox: las credenciales de prueba se piden a soporte con el NIT.",
    },
    {
      id: "partnerId",
      label: "Partner-Id",
      type: "text",
      placeholder: "active-clone",
      configKey: "partnerId",
      envVar: "SIIGO_PARTNER_ID",
      helpText:
        "Nombre con el que Siigo identifica la integracion. Si lo dejas vacio se manda active-clone.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testSiigo } = await import("./test");
      return testSiigo;
    },
  },

  actions: [
    {
      slug: "create-invoice",
      label: "Crear factura",
      description:
        "Crea una factura de venta. El cliente, el vendedor y los productos tienen que existir en Siigo. Con enviar a la DIAN la factura se timbra.",
      category: "Siigo",
      stepFunction: "createInvoiceStep",
      stepImportPath: "create-invoice",
      outputFields: [
        { field: "id", description: "Id de la factura" },
        { field: "name", description: "Tipo + codigo + numero" },
        { field: "number", description: "Consecutivo" },
        { field: "total", description: "Total de la factura" },
      ],
      configFields: [
        text("documentId", "Tipo de comprobante", "24", true),
        text("customerIdentification", "Identificacion del cliente", "{{Listar clientes.customers[0].identification}}", true),
        text("sellerId", "Id del vendedor", "{{Listar usuarios.seller}}", true),
        {
          key: "itemsJson",
          label: "Items (JSON)",
          type: "template-textarea" as const,
          placeholder: '[{"code":"001","quantity":1,"price":19900}]',
          rows: 4,
          required: true,
        },
        text("date", "Fecha (yyyy-MM-dd)", "2026-12-27"),
        {
          key: "stampSend",
          label: "Enviar a la DIAN",
          type: "select" as const,
          options: [
            { value: "false", label: "No" },
            { value: "true", label: "Si, timbrar" },
          ],
          defaultValue: "false",
        },
        {
          key: "mailSend",
          label: "Enviar por correo al cliente",
          type: "select" as const,
          options: [
            { value: "false", label: "No" },
            { value: "true", label: "Si" },
          ],
          defaultValue: "false",
        },
        {
          key: "observations",
          label: "Observaciones",
          type: "template-textarea" as const,
          placeholder: "Opcional, hasta 4000 caracteres",
          rows: 2,
        },
      ],
    },
    {
      slug: "get-invoice",
      label: "Consultar factura",
      description:
        "Lee una factura por su id: numero, fecha, total, saldo y estado.",
      category: "Siigo",
      stepFunction: "getInvoiceStep",
      stepImportPath: "get-invoice",
      outputFields: [
        { field: "name", description: "Tipo + codigo + numero" },
        { field: "total", description: "Total" },
        { field: "status", description: "Estado" },
      ],
      configFields: [
        text("invoiceId", "Id de la factura", "{{Crear factura.id}}", true),
      ],
    },
    {
      slug: "list-customers",
      label: "Listar clientes",
      description:
        "Trae los terceros de Siigo con identificacion, nombre y estado. Se puede filtrar por identificacion.",
      category: "Siigo",
      stepFunction: "listCustomersStep",
      stepImportPath: "list-customers",
      outputFields: [
        { field: "customers", description: "Clientes (id, identification, name, active)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        text("identification", "Identificacion", "900123456"),
        text("limit", "Cuantos traer", "20"),
      ],
    },
    {
      slug: "list-products",
      label: "Listar productos",
      description:
        "Trae los productos y servicios de Siigo con codigo, nombre, precio y stock.",
      category: "Siigo",
      stepFunction: "listProductsStep",
      stepImportPath: "list-products",
      outputFields: [
        { field: "products", description: "Productos (id, code, name, price, stock)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        text("code", "Codigo del producto", "001"),
        text("limit", "Cuantos traer", "20"),
      ],
    },
  ],
};

registerIntegration(siigoPlugin);
export default siigoPlugin;
