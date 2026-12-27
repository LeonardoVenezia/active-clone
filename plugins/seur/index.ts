import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { SeurIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key, label, type: "template-input" as const, placeholder, example: placeholder,
  ...(required ? { required: true } : {}),
});

const seurPlugin: IntegrationPlugin = {
  type: "seur",
  label: "SEUR",
  description: "Cotizá y creá envíos con la API pública de SEUR",
  icon: SeurIcon,
  formFields: [
    { id: "clientId", label: "Client ID", type: "text", placeholder: "Client ID de SEUR", configKey: "clientId", envVar: "SEUR_CLIENT_ID", helpText: "Se obtiene en la plataforma SDS de SEUR (sds.seur.io).", helpLink: { text: "sds.seur.io", url: "https://sds.seur.io" } },
    { id: "clientSecret", label: "Client Secret", type: "password", placeholder: "Client Secret de SEUR", configKey: "clientSecret", envVar: "SEUR_CLIENT_SECRET", helpText: "Se genera junto con el Client ID." },
    { id: "environment", label: "Environment", type: "text", placeholder: "preproduction", configKey: "environment", envVar: "SEUR_ENVIRONMENT", helpText: "preproduction usa servicios.apipre.seur.io; production usa pic-pro.apicast.seur.io." },
  ],
  testConfig: { getTestFunction: async () => { const { testSeur } = await import("./test"); return testSeur; } },
  actions: [
    {
      slug: "get-rates", label: "Get Rates", description: "Quote a shipment with SEUR", category: "SEUR",
      stepFunction: "getRatesStep", stepImportPath: "get-rates",
      outputFields: [{ field: "raw", description: "SEUR valuation response" }],
      configFields: [
        {
          key: "payload",
          label: "JSON body",
          type: "template-textarea",
          placeholder: '{"destination": {...}}',
          example: '{"destination": {"postalCode": "28001", "countryCode": "ES"}}',
          rows: 6,
          required: true,
        },
      ],
    },
    {
      slug: "create-shipment", label: "Create Shipment", description: "Record a shipment with SEUR", category: "SEUR",
      stepFunction: "createShipmentStep", stepImportPath: "create-shipment",
      outputFields: [{ field: "raw", description: "SEUR shipment response (includes the shipment code)" }],
      configFields: [
        {
          key: "payload",
          label: "JSON body",
          type: "template-textarea",
          placeholder: '{"reference": "ORDER-1001"}',
          example: '{"reference": "ORDER-1001"}',
          rows: 8,
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(seurPlugin);
export default seurPlugin;
