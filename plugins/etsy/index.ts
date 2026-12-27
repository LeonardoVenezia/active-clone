import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { EtsyIcon } from "./icon";

const text = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const etsyPlugin: IntegrationPlugin = {
  type: "etsy",
  label: "Etsy",
  description:
    "Tienda de Etsy: listings activos y detalle de un listing. Los pedidos y el stock necesitan OAuth, que todavia no esta",
  icon: EtsyIcon,

  formFields: [
    {
      id: "keystring",
      label: "Keystring",
      type: "text",
      placeholder: "1aa2bb33c44d55eeeeee6fff",
      configKey: "keystring",
      envVar: "ETSY_KEYSTRING",
      helpText: "Sale en etsy.com/developers, en Your Apps.",
      helpLink: {
        text: "etsy.com/developers/your-apps",
        url: "https://www.etsy.com/developers/your-apps",
      },
    },
    {
      id: "sharedSecret",
      label: "Shared secret",
      type: "password",
      placeholder: "a1b2c3d4e5",
      configKey: "sharedSecret",
      envVar: "ETSY_SHARED_SECRET",
      helpText:
        "Va en el mismo header que la keystring, separado por dos puntos: Etsy rechaza la keystring sola.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testEtsy } = await import("./test");
      return testEtsy;
    },
  },

  actions: [
    {
      slug: "list-listings",
      label: "Listar listings activos",
      description:
        "Trae los listings publicados de la tienda con titulo, precio, moneda y cantidad disponible.",
      category: "Etsy",
      stepFunction: "listListingsStep",
      stepImportPath: "list-listings",
      outputFields: [
        { field: "listings", description: "Listings (listingId, title, state, price, quantity)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        text("shopId", "Id de la tienda", "12345678", true),
        text("limit", "Cuantos traer", "25"),
      ],
    },
    {
      slug: "get-listing",
      label: "Leer listing",
      description:
        "Lee un listing por su id, con titulo, estado, precio, stock y link.",
      category: "Etsy",
      stepFunction: "getListingStep",
      stepImportPath: "get-listing",
      outputFields: [
        { field: "title", description: "Titulo" },
        { field: "price", description: "Precio" },
        { field: "quantity", description: "Cantidad" },
      ],
      configFields: [
        text("listingId", "Id del listing", "{{Listar listings activos.listings[0].listingId}}", true),
      ],
    },
  ],
};

registerIntegration(etsyPlugin);
export default etsyPlugin;
