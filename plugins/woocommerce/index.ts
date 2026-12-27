import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { WoocommerceIcon } from "./icon";

const woocommercePlugin: IntegrationPlugin = {
  type: "woocommerce",
  label: "WooCommerce",
  description:
    "Pedidos, productos y stock de tu tienda WooCommerce, con la API REST v3",

  icon: WoocommerceIcon,

  formFields: [
    {
      id: "storeUrl",
      label: "URL de la tienda",
      type: "text",
      placeholder: "mitienda.com",
      configKey: "storeUrl",
      envVar: "WOOCOMMERCE_STORE_URL",
      helpText: "El dominio donde esta la tienda. Si esta en una subcarpeta, incluila.",
    },
    {
      id: "consumerKey",
      label: "Consumer key",
      type: "text",
      placeholder: "ck_...",
      configKey: "consumerKey",
      envVar: "WOOCOMMERCE_CONSUMER_KEY",
      helpText:
        "Se genera en WooCommerce, Ajustes, Avanzado, API REST, Agregar clave, con permiso de lectura y escritura.",
      helpLink: {
        text: "Documentacion de WooCommerce",
        url: "https://woocommerce.github.io/woocommerce-rest-api-docs/",
      },
    },
    {
      id: "consumerSecret",
      label: "Consumer secret",
      type: "password",
      placeholder: "cs_...",
      configKey: "consumerSecret",
      envVar: "WOOCOMMERCE_CONSUMER_SECRET",
      helpText: "Se muestra una sola vez al crear la clave. Si se pierde, se genera otra.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testWoocommerce } = await import("./test");
      return testWoocommerce;
    },
  },

  actions: [
    {
      slug: "list-orders",
      label: "Listar pedidos",
      description:
        "Lista los pedidos de la tienda, con filtro por estado y busqueda por texto.",
      category: "WooCommerce",
      stepFunction: "listOrdersStep",
      stepImportPath: "list-orders",
      outputFields: [
        { field: "orders", description: "Pedidos (id, number, status, total, cliente, items)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "any", label: "Todos" },
            { value: "pending", label: "Pendiente de pago" },
            { value: "processing", label: "En proceso" },
            { value: "on-hold", label: "En espera" },
            { value: "completed", label: "Completado" },
            { value: "cancelled", label: "Cancelado" },
            { value: "refunded", label: "Reembolsado" },
            { value: "failed", label: "Fallido" },
          ],
          defaultValue: "any",
        },
        { key: "search", label: "Buscar", type: "template-input", placeholder: "ana@correo.com" },
        {
          key: "perPage",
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
        "Lee un pedido completo: estado, total, datos del cliente y lineas.",
      category: "WooCommerce",
      stepFunction: "getOrderStep",
      stepImportPath: "get-order",
      outputFields: [
        { field: "id", description: "ID del pedido" },
        { field: "number", description: "Numero de pedido" },
        { field: "status", description: "Estado" },
        { field: "total", description: "Total" },
        { field: "items", description: "Lineas (name, quantity, total)" },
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
      slug: "update-order-status",
      label: "Cambiar estado de pedido",
      description:
        "Cambia el estado de un pedido. Acepta solo los estados que conoce WooCommerce.",
      category: "WooCommerce",
      stepFunction: "updateOrderStatusStep",
      stepImportPath: "update-order-status",
      outputFields: [
        { field: "id", description: "ID del pedido" },
        { field: "status", description: "Estado nuevo" },
      ],
      configFields: [
        {
          key: "orderId",
          label: "ID del pedido",
          type: "template-input",
          placeholder: "{{Listar pedidos.orders[0].id}}",
          required: true,
        },
        {
          key: "status",
          label: "Estado nuevo",
          type: "select",
          options: [
            { value: "pending", label: "Pendiente de pago" },
            { value: "processing", label: "En proceso" },
            { value: "on-hold", label: "En espera" },
            { value: "completed", label: "Completado" },
            { value: "cancelled", label: "Cancelado" },
            { value: "refunded", label: "Reembolsado" },
            { value: "failed", label: "Fallido" },
          ],
          defaultValue: "completed",
        },
      ],
    },
    {
      slug: "update-stock",
      label: "Actualizar stock",
      description:
        "Fija el stock de un producto o de una variante y activa el control de stock.",
      category: "WooCommerce",
      stepFunction: "updateStockStep",
      stepImportPath: "update-stock",
      outputFields: [
        { field: "id", description: "ID del producto" },
        { field: "name", description: "Nombre" },
        { field: "stock", description: "Stock que quedo" },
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
          key: "variationId",
          label: "ID de la variante",
          type: "template-input",
          placeholder: "Opcional",
          hint: "Solo si el stock es de una variante.",
        },
        {
          key: "stock",
          label: "Stock",
          type: "template-input",
          placeholder: "25",
          required: true,
        },
      ],
    },
    {
      slug: "list-products",
      label: "Listar productos",
      description: "Lista productos con precio, SKU y stock.",
      category: "WooCommerce",
      stepFunction: "listProductsStep",
      stepImportPath: "list-products",
      outputFields: [
        { field: "products", description: "Productos (id, name, sku, price, stock)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        { key: "search", label: "Buscar", type: "template-input", placeholder: "remera" },
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "any", label: "Todos" },
            { value: "publish", label: "Publicados" },
            { value: "draft", label: "Borradores" },
            { value: "private", label: "Privados" },
          ],
          defaultValue: "any",
        },
        {
          key: "perPage",
          label: "Cantidad (max 100)",
          type: "template-input",
          placeholder: "10",
          example: "10",
        },
      ],
    },
  ],
};

registerIntegration(woocommercePlugin);
export default woocommercePlugin;
