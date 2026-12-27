import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { BsaleIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const bsalePlugin: IntegrationPlugin = {
  type: "bsale",
  label: "Bsale",
  description: "Leé productos, documentos y clientes de tu cuenta Bsale",

  icon: BsaleIcon,

  formFields: [
    {
      id: "accessToken",
      label: "Access token",
      type: "password",
      placeholder: "Access token de Bsale",
      configKey: "accessToken",
      envVar: "BSALE_ACCESS_TOKEN",
      helpText: "Se pide a ayuda@bsale.app o se obtiene con OAuth 2.0. Para pruebas, la doc de Bsale genera un token de sandbox.",
      helpLink: { text: "docs.bsale.dev", url: "https://docs.bsale.dev/oauth/" },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testBsale } = await import("./test");
      return testBsale;
    },
  },

  actions: [
    {
      slug: "list-products",
      label: "List Products",
      description: "List products with their base price and stock",
      category: "Bsale",
      stepFunction: "listProductsStep",
      stepImportPath: "list-products",
      outputFields: [
        { field: "count", description: "Total products in the account" },
        { field: "products", description: "Products (id, name, code, price)" },
        { field: "truncated", description: "True when a full page came back: there may be more" },
      ],
      configFields: [
        field("limit", "Limit (max 50)", "25"),
        field("offset", "Offset", "0"),
      ],
    },
    {
      slug: "get-product",
      label: "Get Product",
      description: "Read one product with its variants",
      category: "Bsale",
      stepFunction: "getProductStep",
      stepImportPath: "get-product",
      outputFields: [
        { field: "id", description: "Product ID" },
        { field: "name", description: "Product name" },
        { field: "variants", description: "Variants (id, code, barCode)" },
      ],
      configFields: [field("productId", "Product ID", "1", true)],
    },
    {
      slug: "list-documents",
      label: "List Documents",
      description: "List sales documents: invoices, receipts, delivery notes",
      category: "Bsale",
      stepFunction: "listDocumentsStep",
      stepImportPath: "list-documents",
      outputFields: [
        { field: "count", description: "Total documents in the account" },
        { field: "documents", description: "Documents (id, number, type, total, emission date)" },
        { field: "truncated", description: "True when a full page came back: there may be more" },
      ],
      configFields: [
        field("limit", "Limit (max 50)", "25"),
        field("offset", "Offset", "0"),
      ],
    },
    {
      slug: "get-document",
      label: "Get Document",
      description: "Read one document with its details and totals",
      category: "Bsale",
      stepFunction: "getDocumentStep",
      stepImportPath: "get-document",
      outputFields: [
        { field: "id", description: "Document ID" },
        { field: "number", description: "Document number" },
        { field: "total", description: "Document total" },
        { field: "details", description: "Line items (variant, quantity, net unit value)" },
      ],
      configFields: [field("documentId", "Document ID", "382", true)],
    },
    {
      slug: "list-clients",
      label: "List Clients",
      description: "List clients with their code (RUT) and contact data",
      category: "Bsale",
      stepFunction: "listClientsStep",
      stepImportPath: "list-clients",
      outputFields: [
        { field: "count", description: "Total clients in the account" },
        { field: "clients", description: "Clients (id, code, name, email, phone)" },
        { field: "truncated", description: "True when a full page came back: there may be more" },
      ],
      configFields: [
        field("limit", "Limit (max 50)", "25"),
        field("offset", "Offset", "0"),
      ],
    },
  ],
};

registerIntegration(bsalePlugin);

export default bsalePlugin;
