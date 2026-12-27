import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ShopifyIcon } from "./icon";

const shopifyPlugin: IntegrationPlugin = {
  type: "shopify",
  label: "Shopify",
  description:
    "Pedidos, productos y estado de publicacion de tu tienda Shopify, con una app personalizada",

  icon: ShopifyIcon,

  formFields: [
    {
      id: "shopDomain",
      label: "Dominio de la tienda",
      type: "text",
      placeholder: "mitienda.myshopify.com",
      configKey: "shopDomain",
      envVar: "SHOPIFY_SHOP_DOMAIN",
      helpText: "El dominio .myshopify.com de la tienda (no el dominio propio).",
    },
    {
      id: "accessToken",
      label: "Admin API access token",
      type: "password",
      placeholder: "shpat_...",
      configKey: "accessToken",
      envVar: "SHOPIFY_ACCESS_TOKEN",
      helpText:
        "Se genera en Configuracion, Apps, Desarrollar apps, Crear app, con los permisos de lectura de pedidos y productos.",
      helpLink: {
        text: "Documentacion de Shopify",
        url: "https://shopify.dev/docs/apps/auth/admin-app-access-tokens",
      },
    },
    {
      id: "apiVersion",
      label: "Version de la API",
      type: "text",
      placeholder: "2026-01",
      configKey: "apiVersion",
      envVar: "SHOPIFY_API_VERSION",
      helpText:
        "Shopify mantiene cada version 12 meses. Si la conexion devuelve que la version no existe, pone la vigente que muestra el admin.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testShopify } = await import("./test");
      return testShopify;
    },
  },

  actions: [
    {
      slug: "list-orders",
      label: "Listar pedidos",
      description:
        "Lista los pedidos mas nuevos primero, con busqueda por texto en el formato de Shopify (por ejemplo financial_status:paid).",
      category: "Shopify",
      stepFunction: "listOrdersStep",
      stepImportPath: "list-orders",
      outputFields: [
        { field: "orders", description: "Pedidos (id, name, status, total, cliente, items)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        {
          key: "query",
          label: "Busqueda",
          type: "template-input",
          placeholder: "financial_status:paid",
          hint: "Sintaxis de Shopify. Vacio trae todos.",
        },
        {
          key: "limit",
          label: "Cantidad (max 100)",
          type: "template-input",
          placeholder: "10",
          example: "10",
        },
      ],
    },
    {
      slug: "get-order",
      label: "Leer pedido",
      description:
        "Lee un pedido por su ID: estado de pago, estado de envio, total, cliente y lineas.",
      category: "Shopify",
      stepFunction: "getOrderStep",
      stepImportPath: "get-order",
      outputFields: [
        { field: "name", description: "Numero de pedido (#1001)" },
        { field: "financialStatus", description: "Estado del pago" },
        { field: "fulfillmentStatus", description: "Estado del envio" },
        { field: "total", description: "Total" },
        { field: "items", description: "Lineas (title, quantity)" },
      ],
      configFields: [
        {
          key: "orderId",
          label: "ID del pedido",
          type: "template-input",
          placeholder: "{{Listar pedidos.orders[0].id}}",
          required: true,
        },
      ],
    },
    {
      slug: "list-products",
      label: "Listar productos",
      description:
        "Lista productos con estado, stock total y variantes (SKU, precio y stock por variante).",
      category: "Shopify",
      stepFunction: "listProductsStep",
      stepImportPath: "list-products",
      outputFields: [
        { field: "products", description: "Productos (id, title, status, inventory, variants)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        { key: "query", label: "Busqueda", type: "template-input", placeholder: "remera" },
        {
          key: "limit",
          label: "Cantidad (max 100)",
          type: "template-input",
          placeholder: "10",
          example: "10",
        },
      ],
    },
    {
      slug: "update-product-status",
      label: "Cambiar estado de producto",
      description:
        "Publica, pasa a borrador o archiva un producto (ACTIVE, DRAFT, ARCHIVED).",
      category: "Shopify",
      stepFunction: "updateProductStatusStep",
      stepImportPath: "update-product-status",
      outputFields: [
        { field: "id", description: "ID del producto" },
        { field: "status", description: "Estado nuevo" },
      ],
      configFields: [
        {
          key: "productId",
          label: "ID del producto",
          type: "template-input",
          placeholder: "{{Listar productos.products[0].id}}",
          required: true,
        },
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "ACTIVE", label: "Publicado" },
            { value: "DRAFT", label: "Borrador" },
            { value: "ARCHIVED", label: "Archivado" },
          ],
          defaultValue: "ACTIVE",
        },
      ],
    },
  ],
};

registerIntegration(shopifyPlugin);
export default shopifyPlugin;
