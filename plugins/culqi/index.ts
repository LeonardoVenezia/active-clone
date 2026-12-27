import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { CulqiIcon } from "./icon";

const culqiPlugin: IntegrationPlugin = {
  type: "culqi",
  label: "Culqi",
  description: "Cobros con Culqi: crear el cargo y consultarlo",

  icon: CulqiIcon,

  formFields: [
    {
      id: "privateKey",
      label: "Private key",
      type: "password",
      placeholder: "sk_test_... o sk_live_...",
      configKey: "CULQI_PRIVATE_KEY",
      envVar: "CULQI_PRIVATE_KEY",
      helpText:
        "Llave privada de tu comercio (sk_test_ en pruebas). Está en el panel de Culqi, en Developers > API keys. Documentación en ",
      helpLink: { text: "docs.culqi.com", url: "https://docs.culqi.com/" },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testCulqi } = await import("./test");
      return testCulqi;
    },
  },

  actions: [
    {
      slug: "create-charge",
      label: "Create Charge",
      description:
        "Charge a card token with Culqi and get the charge id and outcome",
      category: "Culqi",
      stepFunction: "createChargeStep",
      stepImportPath: "create-charge",
      outputFields: [
        { field: "id", description: "Charge id" },
        { field: "outcome", description: "venta_exitosa when approved" },
        { field: "amount", description: "Charged amount in cents" },
        { field: "currencyCode", description: "PEN by default" },
        { field: "referenceCode", description: "Culqi reference" },
      ],
      configFields: [
        {
          key: "amountInCents",
          label: "Amount in cents",
          type: "template-input",
          placeholder: "1000",
          required: true,
          hint: "Whole number of cents (1000 = S/ 10.00)",
        },
        {
          key: "email",
          label: "Customer email",
          type: "template-input",
          placeholder: "comprador@example.com",
          required: true,
        },
        {
          key: "sourceId",
          label: "Source id",
          type: "template-input",
          placeholder: "{{token de Culqi Checkout}}",
          required: true,
          hint: "The card token created on the client by Culqi Checkout",
        },
        {
          key: "currencyCode",
          label: "Currency",
          type: "template-input",
          placeholder: "PEN",
        },
        {
          key: "description",
          label: "Description",
          type: "template-input",
          placeholder: "Pedido 1234",
        },
      ],
    },
    {
      slug: "get-charge",
      label: "Get Charge",
      description: "Read a Culqi charge by id",
      category: "Culqi",
      stepFunction: "getChargeStep",
      stepImportPath: "get-charge",
      outputFields: [
        { field: "outcome", description: "venta_exitosa when approved" },
        { field: "amount", description: "Amount in cents" },
        { field: "referenceCode", description: "Culqi reference" },
      ],
      configFields: [
        {
          key: "chargeId",
          label: "Charge id",
          type: "template-input",
          placeholder: "{{Create Charge.id}}",
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(culqiPlugin);

export default culqiPlugin;
