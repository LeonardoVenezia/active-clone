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
  description: "Consultá productos de tu catálogo en Falabella Seller Center",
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
  ],
};

registerIntegration(falabellaPlugin);
export default falabellaPlugin;
