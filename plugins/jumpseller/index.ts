import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { JumpsellerIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const select = (
  key: string,
  label: string,
  options: { value: string; label: string }[],
  defaultValue?: string
) => ({
  key,
  label,
  type: "select" as const,
  options,
  ...(defaultValue ? { defaultValue } : {}),
});

const jumpsellerPlugin: IntegrationPlugin = {
  type: "jumpseller",
  label: "Jumpseller",
  description: "Leé productos y pedidos de tu tienda Jumpseller y actualizá stock y envíos",

  icon: JumpsellerIcon,

  formFields: [
    {
      id: "login",
      label: "Login",
      type: "text",
      placeholder: "tu-tienda",
      configKey: "login",
      envVar: "JUMPSELLER_LOGIN",
      helpText: "En Jumpseller: Administración > Cuenta > API. Es el login de la cuenta.",
      helpLink: { text: "jumpseller.com/support/api", url: "https://jumpseller.com/support/api" },
    },
    {
      id: "authToken",
      label: "Auth token",
      type: "password",
      placeholder: "Auth token de Jumpseller",
      configKey: "authToken",
      envVar: "JUMPSELLER_AUTH_TOKEN",
      helpText: "Se genera en la misma pantalla, debajo del login.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testJumpseller } = await import("./test");
      return testJumpseller;
    },
  },

  actions: [
    {
      slug: "get-store-info",
      label: "Get Store Info",
      description: "Read the store name, URL, currency and contact email",
      category: "Jumpseller",
      stepFunction: "getStoreInfoStep",
      stepImportPath: "get-store-info",
      outputFields: [
        { field: "id", description: "Store ID" },
        { field: "name", description: "Store name" },
        { field: "url", description: "Public store URL" },
        { field: "currency", description: "Store currency code" },
      ],
      configFields: [],
    },
    {
      slug: "list-products",
      label: "List Products",
      description: "List products with their price and stock",
      category: "Jumpseller",
      stepFunction: "listProductsStep",
      stepImportPath: "list-products",
      outputFields: [
        { field: "count", description: "Products returned" },
        { field: "products", description: "Products (id, name, sku, price, stock)" },
        { field: "truncated", description: "True when a full page came back: there may be more" },
      ],
      configFields: [
        field("limit", "Limit (max 100)", "50"),
        field("page", "Page", "1"),
      ],
    },
    {
      slug: "get-product",
      label: "Get Product",
      description: "Read one product with its variants and stock",
      category: "Jumpseller",
      stepFunction: "getProductStep",
      stepImportPath: "get-product",
      outputFields: [
        { field: "id", description: "Product ID" },
        { field: "name", description: "Product name" },
        { field: "price", description: "Product price" },
        { field: "variants", description: "Variants (id, sku, price, stock)" },
      ],
      configFields: [field("productId", "Product ID", "1234567", true)],
    },
    {
      slug: "update-variant-stock",
      label: "Update Variant Stock",
      description: "Set the stock of a product variant",
      category: "Jumpseller",
      stepFunction: "updateVariantStockStep",
      stepImportPath: "update-variant-stock",
      outputFields: [
        { field: "variantId", description: "Variant ID" },
        { field: "stock", description: "Stock after the update" },
        { field: "stockUnlimited", description: "Whether the variant ignores stock" },
      ],
      configFields: [
        field("productId", "Product ID", "1234567", true),
        field("variantId", "Variant ID", "7654321", true),
        field("stock", "Stock", "25", true),
        select("stockUnlimited", "Unlimited stock", [
          { value: "", label: "Keep as is" },
          { value: "false", label: "No, use the stock number" },
          { value: "true", label: "Yes, ignore stock" },
        ]),
      ],
    },
    {
      slug: "list-orders",
      label: "List Orders",
      description: "List orders, filtered by status or fulfillment",
      category: "Jumpseller",
      stepFunction: "listOrdersStep",
      stepImportPath: "list-orders",
      outputFields: [
        { field: "count", description: "Orders returned" },
        { field: "orders", description: "Orders (id, status, total, created_at, customer)" },
        { field: "truncated", description: "True when a full page came back: there may be more" },
      ],
      configFields: [
        select("status", "Status", [
          { value: "", label: "Any" },
          { value: "paid", label: "Paid" },
          { value: "created", label: "Created" },
          { value: "pending_payment", label: "Pending payment" },
          { value: "canceled", label: "Canceled" },
          { value: "abandoned", label: "Abandoned" },
        ]),
        select("fulfillment", "Fulfillment", [
          { value: "", label: "Any" },
          { value: "unfulfilled", label: "Unfulfilled" },
          { value: "fulfilled", label: "Fulfilled" },
        ]),
        select("dateFilter", "Date filter", [
          { value: "", label: "Any" },
          { value: "today", label: "Today" },
          { value: "yesterday", label: "Yesterday" },
          { value: "last7days", label: "Last 7 days" },
          { value: "last30days", label: "Last 30 days" },
          { value: "last90days", label: "Last 90 days" },
        ]),
        field("limit", "Limit (max 100)", "50"),
        field("page", "Page", "1"),
      ],
    },
    {
      slug: "get-order",
      label: "Get Order",
      description: "Read one order with its items, totals and shipping data",
      category: "Jumpseller",
      stepFunction: "getOrderStep",
      stepImportPath: "get-order",
      outputFields: [
        { field: "id", description: "Order ID" },
        { field: "status", description: "Order status" },
        { field: "total", description: "Order total" },
        { field: "items", description: "Items (name, sku, quantity, price)" },
        { field: "shipping", description: "Shipping address and tracking" },
      ],
      configFields: [field("orderId", "Order ID", "9876543", true)],
    },
    {
      slug: "update-order",
      label: "Update Order",
      description: "Change an order's status or save its tracking data",
      category: "Jumpseller",
      stepFunction: "updateOrderStep",
      stepImportPath: "update-order",
      outputFields: [
        { field: "id", description: "Order ID" },
        { field: "status", description: "Status after the update" },
        { field: "trackingNumber", description: "Tracking number saved" },
      ],
      configFields: [
        field("orderId", "Order ID", "9876543", true),
        select("status", "Status", [
          { value: "", label: "Keep as is" },
          { value: "Paid", label: "Paid" },
          { value: "Pending Payment", label: "Pending Payment" },
          { value: "Canceled", label: "Canceled" },
          { value: "Abandoned", label: "Abandoned" },
        ]),
        select("shipmentStatus", "Shipment status", [
          { value: "", label: "Keep as is" },
          { value: "requested", label: "Requested" },
          { value: "in_transit", label: "In transit" },
          { value: "delivered", label: "Delivered" },
          { value: "failed", label: "Failed" },
          { value: "pickup_available", label: "Pickup available" },
        ]),
        field("trackingNumber", "Tracking number", "CHX-123456"),
        field("trackingCompany", "Tracking company", "Chilexpress"),
        field("trackingUrl", "Tracking URL", "https://..."),
      ],
    },
  ],
};

registerIntegration(jumpsellerPlugin);

export default jumpsellerPlugin;
