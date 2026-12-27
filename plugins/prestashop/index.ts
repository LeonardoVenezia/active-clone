import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { PrestashopIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const prestashopPlugin: IntegrationPlugin = {
  type: "prestashop",
  label: "PrestaShop",
  description: "Leé pedidos y productos de tu tienda PrestaShop y actualizá stock",

  icon: PrestashopIcon,

  formFields: [
    {
      id: "storeUrl",
      label: "Store URL",
      type: "url",
      placeholder: "https://mitienda.com",
      configKey: "storeUrl",
      envVar: "PRESTASHOP_STORE_URL",
      helpText: "La URL de la tienda, sin /api al final.",
    },
    {
      id: "wsKey",
      label: "Webservice key",
      type: "password",
      placeholder: "Clave del webservice",
      configKey: "wsKey",
      envVar: "PRESTASHOP_WS_KEY",
      helpText: "En el back office: Parámetros avanzados > Webservice. Hay que habilitarlo y crear una clave con permisos.",
      helpLink: { text: "devdocs.prestashop-project.org", url: "https://devdocs.prestashop-project.org/9/webservice/tutorials/creating-access/" },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testPrestashop } = await import("./test");
      return testPrestashop;
    },
  },

  actions: [
    {
      slug: "list-orders",
      label: "List Orders",
      description: "List orders with their status, total and customer",
      category: "PrestaShop",
      stepFunction: "listOrdersStep",
      stepImportPath: "list-orders",
      outputFields: [
        { field: "count", description: "Orders returned" },
        { field: "orders", description: "Orders (id, reference, current state, total paid, date)" },
      ],
      configFields: [field("limit", "Limit", "25"), field("offset", "Offset", "0")],
    },
    {
      slug: "get-order",
      label: "Get Order",
      description: "Read one order: state, total, customer and line items",
      category: "PrestaShop",
      stepFunction: "getOrderStep",
      stepImportPath: "get-order",
      outputFields: [
        { field: "id", description: "Order ID" },
        { field: "reference", description: "Order reference" },
        { field: "totalPaid", description: "Total paid" },
        { field: "rows", description: "Line items (product, quantity, unit price)" },
      ],
      configFields: [field("orderId", "Order ID", "12", true)],
    },
    {
      slug: "list-products",
      label: "List Products",
      description: "List products with price and reference",
      category: "PrestaShop",
      stepFunction: "listProductsStep",
      stepImportPath: "list-products",
      outputFields: [
        { field: "count", description: "Products returned" },
        { field: "products", description: "Products (id, name, reference, price)" },
      ],
      configFields: [field("limit", "Limit", "25"), field("offset", "Offset", "0")],
    },
    {
      slug: "update-stock",
      label: "Update Stock",
      description: "Set the quantity of a stock_available entry",
      category: "PrestaShop",
      stepFunction: "updateStockStep",
      stepImportPath: "update-stock",
      outputFields: [
        { field: "stockAvailableId", description: "stock_available ID" },
        { field: "quantity", description: "Quantity after the update" },
      ],
      configFields: [
        field("stockAvailableId", "Stock available ID", "1", true),
        field("quantity", "Quantity", "25", true),
      ],
    },
  ],
};

registerIntegration(prestashopPlugin);

export default prestashopPlugin;
