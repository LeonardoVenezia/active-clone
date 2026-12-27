import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { AmazonIcon } from "./icon";

const text = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const amazonPlugin: IntegrationPlugin = {
  type: "amazon",
  label: "Amazon",
  description:
    "Seller Central con la API de Selling Partner: pedidos, items de un pedido y stock de Fulfillment by Amazon",
  icon: AmazonIcon,

  formFields: [
    {
      id: "refreshToken",
      label: "Refresh token",
      type: "password",
      placeholder: "Atzr|...",
      configKey: "refreshToken",
      envVar: "AMAZON_REFRESH_TOKEN",
      helpText:
        "Sale de autorizar tu app en Seller Central. Es del vendedor, no de la app: cada cuenta autoriza la suya.",
      helpLink: {
        text: "developer-docs.amazon.com/sp-api",
        url: "https://developer-docs.amazon.com/sp-api/docs/connecting-to-the-selling-partner-api",
      },
    },
    {
      id: "lwaClientId",
      label: "LWA client id",
      type: "text",
      placeholder: "amzn1.application-oa2-client...",
      configKey: "lwaClientId",
      envVar: "AMAZON_LWA_CLIENT_ID",
      helpText: "De la app registrada en Seller Central, seccion Desarrollar apps.",
    },
    {
      id: "lwaClientSecret",
      label: "LWA client secret",
      type: "password",
      placeholder: "amzn1.oa2-cs.v1...",
      configKey: "lwaClientSecret",
      envVar: "AMAZON_LWA_CLIENT_SECRET",
    },
    {
      id: "awsAccessKey",
      label: "AWS access key id",
      type: "password",
      placeholder: "AKIA...",
      configKey: "awsAccessKey",
      envVar: "AMAZON_AWS_ACCESS_KEY",
      helpText:
        "Credenciales de IAM del vendedor. La firma de cada request va con estas claves.",
    },
    {
      id: "awsSecretKey",
      label: "AWS secret access key",
      type: "password",
      placeholder: "secret",
      configKey: "awsSecretKey",
      envVar: "AMAZON_AWS_SECRET_KEY",
    },
    {
      id: "region",
      label: "Region",
      type: "text",
      placeholder: "na",
      configKey: "region",
      envVar: "AMAZON_REGION",
      helpText:
        "na (America, incluida Argentina y Mexico), eu (Europa) o fe (Extremo Oriente). Si lo dejas vacio usa na.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testAmazon } = await import("./test");
      return testAmazon;
    },
  },

  actions: [
    {
      slug: "list-orders",
      label: "Listar pedidos",
      description:
        "Trae los pedidos de los ultimos dos años (los de Japon, Australia y Singapur desde 2016). Se filtra por marketplace y por fecha de creacion.",
      category: "Amazon",
      stepFunction: "listOrdersStep",
      stepImportPath: "list-orders",
      outputFields: [
        { field: "orders", description: "Pedidos (amazonOrderId, status, purchaseDate, orderTotal)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        text("marketplaceIds", "Marketplace", "ATVPDKIKX0DER", true),
        text("createdAfter", "Creados desde", "2026-12-01"),
        text("createdBefore", "Creados hasta", "2026-12-27"),
        text("orderStatuses", "Estados", "Unshipped,PartiallyShipped"),
        text("maxResults", "Cuantos traer", "50"),
      ],
    },
    {
      slug: "get-order",
      label: "Leer pedido",
      description:
        "Lee un pedido por su id, con estado, fecha, total y cuantas unidades van enviadas.",
      category: "Amazon",
      stepFunction: "getOrderStep",
      stepImportPath: "get-order",
      outputFields: [
        { field: "status", description: "Estado del pedido" },
        { field: "orderTotal", description: "Total" },
        { field: "itemsUnshipped", description: "Unidades sin enviar" },
      ],
      configFields: [
        text("orderId", "Id del pedido", "{{Listar pedidos.orders[0].amazonOrderId}}", true),
      ],
    },
    {
      slug: "get-order-items",
      label: "Leer items de un pedido",
      description:
        "Devuelve los items de un pedido con ASIN, SKU, titulo, cantidad y precio.",
      category: "Amazon",
      stepFunction: "getOrderItemsStep",
      stepImportPath: "get-order-items",
      outputFields: [
        { field: "items", description: "Items (asin, sku, title, quantity, price)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        text("orderId", "Id del pedido", "{{Listar pedidos.orders[0].amazonOrderId}}", true),
      ],
    },
    {
      slug: "get-inventory",
      label: "Ver stock FBA",
      description:
        "Stock de Fulfillment by Amazon por SKU: total, disponible para vender y en transito. Se puede pedir un SKU puntual.",
      category: "Amazon",
      stepFunction: "getInventoryStep",
      stepImportPath: "get-inventory",
      outputFields: [
        { field: "inventory", description: "Stock (asin, sku, totalQuantity, fulfillable, inbound)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        text("marketplaceId", "Marketplace", "ATVPDKIKX0DER", true),
        text("skus", "SKUs", "SKU-1,SKU-2"),
      ],
    },
  ],
};

registerIntegration(amazonPlugin);
export default amazonPlugin;
