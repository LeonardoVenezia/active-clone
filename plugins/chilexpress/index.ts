import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ChilexpressIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const chilexpressPlugin: IntegrationPlugin = {
  type: "chilexpress",
  label: "Chilexpress",
  description: "Cotizá envíos de Chilexpress por código de comuna",

  icon: ChilexpressIcon,

  formFields: [
    {
      id: "subscriptionKey",
      label: "Subscription key",
      type: "password",
      placeholder: "Ocp-Apim-Subscription-Key",
      configKey: "subscriptionKey",
      envVar: "CHILEXPRESS_SUBSCRIPTION_KEY",
      helpText: "En developers.wschilexpress.com, suscribite a la API Cotizador y copiá la Primary Key de tu perfil.",
      helpLink: { text: "developers.wschilexpress.com", url: "https://developers.wschilexpress.com/" },
    },
    {
      id: "environment",
      label: "Environment",
      type: "text",
      placeholder: "test",
      configKey: "environment",
      envVar: "CHILEXPRESS_ENVIRONMENT",
      helpText: "test usa testservices (claves de suscripción), production usa services y pide credenciales productivas.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testChilexpress } = await import("./test");
      return testChilexpress;
    },
  },

  actions: [
    {
      slug: "get-rates",
      label: "Get Shipping Rates",
      description: "Quote a shipment between two counties (comunas) with the courier or business rating API",
      category: "Chilexpress",
      stepFunction: "getRatesStep",
      stepImportPath: "get-rates",
      outputFields: [
        { field: "count", description: "Services quoted" },
        { field: "options", description: "Options (service, price, delivery days)" },
        { field: "cheapest", description: "Cheapest option" },
      ],
      configFields: [
        field("originCountyCode", "Origin county code", "PUDA", true),
        field("destinationCountyCode", "Destination county code", "STGO", true),
        field("weightKg", "Weight (kg)", "1", true),
        field("heightCm", "Height (cm)", "10", true),
        field("widthCm", "Width (cm)", "10", true),
        field("lengthCm", "Length (cm)", "10", true),
        field("declaredWorth", "Declared worth (CLP)", "1000"),
        {
          key: "rateType",
          label: "Rate type",
          type: "select",
          options: [
            { value: "courier", label: "Courier" },
            { value: "business", label: "Business" },
          ],
          defaultValue: "courier",
        },
      ],
    },
  ],
};

registerIntegration(chilexpressPlugin);

export default chilexpressPlugin;
