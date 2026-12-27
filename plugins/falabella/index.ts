import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { FalabellaIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key, label, type: "template-input" as const, placeholder, example: placeholder,
  ...(required ? { required: true } : {}),
});

const falabellaPlugin: IntegrationPlugin = {
  type: "falabella",
  label: "Falabella Seller Center",
  description:
    "Consulta productos y ordenes, y actualiza stock en Falabella Seller Center",
  icon: FalabellaIcon,
  formFields: [
    { id: "userId", label: "User ID", type: "text", placeholder: "email@vendedor.com", configKey: "userId", envVar: "FALABELLA_USER_ID", helpText: "En sellercenter.falabella.com: Mi cuenta > Usuarios. El email es el User ID.", helpLink: { text: "developers.falabella.com", url: "https://developers.falabella.com/docs/operate-with-apis" } },
    { id: "apiKey", label: "API Key", type: "password", placeholder: "API Key", configKey: "apiKey", envVar: "FALABELLA_API_KEY", helpText: "Está en la misma tabla de usuarios. No viaja en las llamadas: se usa para firmar." },
  ],
  testConfig: { getTestFunction: async () => { const { testFalabella } = await import("./test"); return testFalabella; } },
  actions: [
    {
      slug: "get-products", label: "Get Products", description: "List the products of your seller catalog", category: "Falabella Seller Center",
      stepFunction: "getProductsStep", stepImportPath: "get-products",
      outputFields: [{ field: "count", description: "Products returned" }, { field: "products", description: "Products (SellerSku, Name, Price, Quantity)" }],
      configFields: [field("limit", "Limit", "50"), field("filter", "Filter (all, live, inactive)", "all")],
    },
    {
      slug: "update-stock",
      label: "Actualizar stock",
      description:
        "Fija el stock de un SKU en la bodega principal o en una bodega puntual. No sirve para bodegas de Fulfillment by Falabella.",
      category: "Falabella Seller Center",
      stepFunction: "updateStockStep",
      stepImportPath: "update-stock",
      outputFields: [
        { field: "sku", description: "SellerSku" },
        { field: "quantity", description: "Stock que quedo" },
      ],
      configFields: [
        field("sellerSku", "SellerSku", "{{Listar productos.products[0].SellerSku}}", true),
        field("quantity", "Stock", "25", true),
        {
          key: "warehouseId",
          label: "ID de bodega",
          type: "template-input",
          placeholder: "Opcional",
          hint: "Si tenes una sola bodega, dejalo vacio.",
        },
      ],
    },
    {
      slug: "list-orders",
      label: "Listar ordenes",
      description:
        "Trae las ultimas ordenes del seller center (hasta 100) con estado, cliente, monto y cantidad de items.",
      category: "Falabella Seller Center",
      stepFunction: "listOrdersStep",
      stepImportPath: "list-orders",
      outputFields: [
        { field: "orders", description: "Ordenes (orderId, status, createdAt, customerName, price)" },
        { field: "count", description: "Cuantas volvieron" },
      ],
      configFields: [],
    },
    {
      slug: "get-order-items",
      label: "Leer items de una orden",
      description:
        "Devuelve los items de una orden con SKU, nombre, cantidad, precio y estado.",
      category: "Falabella Seller Center",
      stepFunction: "getOrderItemsStep",
      stepImportPath: "get-order-items",
      outputFields: [
        { field: "items", description: "Items (orderItemId, sku, name, quantity, price, status)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        field("orderId", "OrderId", "{{Listar ordenes.orders[0].orderId}}", true),
      ],
    },
  ],
};

registerIntegration(falabellaPlugin);
export default falabellaPlugin;
