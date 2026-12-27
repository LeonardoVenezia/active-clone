import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { PlacetoPayIcon } from "./icon";

const placetoPayPlugin: IntegrationPlugin = {
  type: "placetopay",
  label: "PlacetoPay",
  description:
    "Cobros con PlacetoPay Checkout: crear la sesión de pago y consultar su estado",

  icon: PlacetoPayIcon,

  formFields: [
    {
      id: "login",
      label: "Login del sitio",
      type: "text",
      placeholder: "login del sitio PlacetoPay",
      configKey: "PLACETOPAY_LOGIN",
      envVar: "PLACETOPAY_LOGIN",
      helpText:
        "Identificador del sitio que entrega PlacetoPay al afiliar el comercio. Documentación en ",
      helpLink: {
        text: "docs.placetopay.dev",
        url: "https://docs.placetopay.dev/",
      },
    },
    {
      id: "secretKey",
      label: "Secret key",
      type: "password",
      placeholder: "Llave secreta del sitio",
      configKey: "PLACETOPAY_SECRET_KEY",
      envVar: "PLACETOPAY_SECRET_KEY",
      helpText:
        "Llave privada del sitio. Con ella se calcula el tranKey de cada petición.",
    },
    {
      id: "environment",
      label: "Environment",
      type: "text",
      placeholder: "colombia_test",
      configKey: "PLACETOPAY_ENVIRONMENT",
      envVar: "PLACETOPAY_ENVIRONMENT",
      helpText:
        "colombia_test, ecuador_test, colombia o ecuador. Cualquier otro valor usa el ambiente de pruebas de Colombia.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testPlacetoPay } = await import("./test");
      return testPlacetoPay;
    },
  },

  actions: [
    {
      slug: "create-session",
      label: "Create Payment Session",
      description:
        "Create a PlacetoPay Checkout session and get the URL to send the buyer to",
      category: "PlacetoPay",
      stepFunction: "createSessionStep",
      stepImportPath: "create-session",
      outputFields: [
        { field: "requestId", description: "Session id, needed to read its state" },
        { field: "processUrl", description: "Checkout page to redirect the buyer to" },
        { field: "status", description: "Session status" },
      ],
      configFields: [
        {
          key: "reference",
          label: "Reference",
          type: "template-input",
          placeholder: "pedido-1234",
          example: "pedido-1234",
          required: true,
        },
        {
          key: "description",
          label: "Description",
          type: "template-input",
          placeholder: "Pedido 1234",
          example: "Pedido 1234",
          required: true,
        },
        {
          key: "amount",
          label: "Amount",
          type: "template-input",
          placeholder: "50000",
          example: "50000",
          required: true,
        },
        {
          key: "currency",
          label: "Currency",
          type: "template-input",
          placeholder: "COP",
          example: "COP",
        },
        {
          key: "urlReturn",
          label: "Return URL",
          type: "template-input",
          placeholder: "https://tu-sitio.com/pago/retorno",
        },
        {
          key: "urlNotification",
          label: "Notification URL",
          type: "template-input",
          placeholder: "https://tu-sitio.com/api/placetopay/notificacion",
        },
        {
          key: "buyerEmail",
          label: "Buyer email",
          type: "template-input",
          placeholder: "comprador@example.com",
        },
        {
          key: "buyerName",
          label: "Buyer name",
          type: "template-input",
          placeholder: "Nombre del comprador",
        },
        {
          key: "expirationMinutes",
          label: "Expiration (minutes)",
          type: "template-input",
          placeholder: "60",
        },
      ],
    },
    {
      slug: "get-session",
      label: "Get Session",
      description: "Read the state of a PlacetoPay Checkout session",
      category: "PlacetoPay",
      stepFunction: "getSessionStep",
      stepImportPath: "get-session",
      outputFields: [
        { field: "status", description: "APPROVED, PENDING, REJECTED..." },
        { field: "reference", description: "Your reference" },
        { field: "amount", description: "Paid amount" },
        { field: "authorization", description: "Authorization code" },
        { field: "internalReference", description: "PlacetoPay internal reference" },
      ],
      configFields: [
        {
          key: "requestId",
          label: "Request ID",
          type: "template-input",
          placeholder: "{{Create Payment Session.requestId}}",
          example: "{{Create Payment Session.requestId}}",
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(placetoPayPlugin);

export default placetoPayPlugin;
