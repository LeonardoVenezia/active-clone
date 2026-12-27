import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ServientregaIcon } from "./icon";

const field = (key: string, label: string, placeholder: string, required = false) => ({
  key, label, type: "template-input" as const, placeholder, example: placeholder,
  ...(required ? { required: true } : {}),
});

const servientregaPlugin: IntegrationPlugin = {
  type: "servientrega",
  label: "Servientrega",
  description: "Consultá, generá y anulá guías con el web service de Servientrega",
  icon: ServientregaIcon,
  formFields: [
    { id: "login", label: "Login", type: "text", placeholder: "usuario", configKey: "login", envVar: "SERVIENTREGA_LOGIN", helpText: "Credenciales del web service que entrega Servientrega con la cuenta." },
    { id: "password", label: "Password", type: "password", placeholder: "contraseña", configKey: "password", envVar: "SERVIENTREGA_PASSWORD", helpText: "Va en el AuthHeader de cada llamada." },
    { id: "billingCode", label: "Código de facturación", type: "text", placeholder: "1", configKey: "billingCode", envVar: "SERVIENTREGA_BILLING_CODE", helpText: "Id_CodFacturacion de la cuenta." },
    { id: "cargoName", label: "Nombre de cargue", type: "text", placeholder: "cargue", configKey: "cargoName", envVar: "SERVIENTREGA_CARGO_NAME", helpText: "Nombre_Cargue del AuthHeader." },
  ],
  testConfig: { getTestFunction: async () => { const { testServientrega } = await import("./test"); return testServientrega; } },
  actions: [
    {
      slug: "consultar-guias", label: "Query Guides", description: "Query guides by document number", category: "Servientrega",
      stepFunction: "consultarGuiasStep", stepImportPath: "consultar-guias",
      outputFields: [{ field: "raw", description: "SOAP response with the guides" }],
      configFields: [field("numeroGuia", "Guía o documento", "123456", true)],
    },
    {
      slug: "generar-sticker", label: "Generate Sticker", description: "Generate the sticker of one guide or a range", category: "Servientrega",
      stepFunction: "generarStickerStep", stepImportPath: "generar-sticker",
      outputFields: [{ field: "raw", description: "SOAP response with the sticker bytes (base64)" }],
      configFields: [
        field("numGuia", "Guía inicial", "123456", true),
        field("numGuiaFinal", "Guía final", "123456", true),
        field("formato", "Formato de impresión", "1"),
      ],
    },
    {
      slug: "anular-guias", label: "Void Guides", description: "Void one guide or a range", category: "Servientrega",
      stepFunction: "anularGuiasStep", stepImportPath: "anular-guias",
      outputFields: [{ field: "raw", description: "SOAP response with the result per guide" }],
      configFields: [
        field("numGuia", "Guía inicial", "123456", true),
        field("numGuiaFinal", "Guía final", "123456", true),
      ],
    },
    {
      slug: "crear-envio", label: "Create Shipment", description: "Create shipments from EnviosExterno records (WSDL DTO)", category: "Servientrega",
      stepFunction: "crearEnvioStep", stepImportPath: "crear-envio",
      outputFields: [{ field: "raw", description: "SOAP response with the created guides" }],
      configFields: [
        {
          key: "envios",
          label: "EnviosExterno (JSON array)",
          type: "template-textarea",
          placeholder: '[{"Num_Guia": 0, "Des_DiceContener": "Ropa", ...}]',
          example: '[{"Num_Guia": 0, "Num_Piezas": 1, "Des_DiceContener": "Ropa"}]',
          rows: 8,
          required: true,
          hint: "Cada objeto se serializa como <EnviosExterno> con los nombres de campo del WSDL.",
        },
      ],
    },
  ],
};

registerIntegration(servientregaPlugin);
export default servientregaPlugin;
