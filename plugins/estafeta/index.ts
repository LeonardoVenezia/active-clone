import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { EstafetaIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key, label, type: "template-input" as const, placeholder, example: placeholder,
  ...(required ? { required: true } : {}),
});

const estafetaPlugin: IntegrationPlugin = {
  type: "estafeta",
  label: "Estafeta",
  description: "Cotizá envíos de Estafeta con la API de Encamino",
  icon: EstafetaIcon,
  formFields: [
    { id: "apiKey", label: "Encamino API key", type: "text", placeholder: "API key", configKey: "apiKey", envVar: "ENCAMINO_API_KEY", helpText: "Se pide en estafeta.encamino.com. La vía directa de Estafeta es SOAP con contrato comercial.", helpLink: { text: "estafeta.encamino.com/docs", url: "https://estafeta.encamino.com/docs" } },
    { id: "secretKey", label: "Encamino secret", type: "password", placeholder: "Secret key", configKey: "secretKey", envVar: "ENCAMINO_SECRET_KEY", helpText: "Se genera junto con la API key." },
    { id: "environment", label: "Environment", type: "text", placeholder: "stage", configKey: "environment", envVar: "ENCAMINO_ENVIRONMENT", helpText: "stage es gratis y sus guías no son válidas para envío; production consume saldo." },
  ],
  testConfig: { getTestFunction: async () => { const { testEstafeta } = await import("./test"); return testEstafeta; } },
  actions: [
    {
      slug: "get-rates", label: "Get Rates", description: "Quote a shipment between two postal codes", category: "Estafeta",
      stepFunction: "getRatesStep", stepImportPath: "get-rates",
      outputFields: [{ field: "raw", description: "Encamino rate response" }],
      configFields: [
        field("zipOrigin", "Origin postal code", "44100", true),
        field("zipDestination", "Destination postal code", "06600", true),
        field("stateDestination", "Destination state", "Ciudad de Mexico", true),
        field("weightKg", "Weight (kg)", "1", true),
        field("lengthCm", "Length (cm)", "20", true),
        field("heightCm", "Height (cm)", "10", true),
        field("widthCm", "Width (cm)", "15", true),
      ],
    },
  ],
};

registerIntegration(estafetaPlugin);
export default estafetaPlugin;
