import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { DlocalIcon } from "./icon";

const dlocalPlugin: IntegrationPlugin = {
  type: "dlocal",
  label: "dLocal",
  description:
    "Cobros con dLocal en LatAm: crear el pago firmado y consultar su estado",

  icon: DlocalIcon,

  formFields: [
    {
      id: "login",
      label: "x-login",
      type: "text",
      placeholder: "1955gdod",
      configKey: "DLOCAL_LOGIN",
      envVar: "DLOCAL_LOGIN",
      helpText:
        "Login del comercio. Está en el Merchant Dashboard de dLocal, en Developers → Integration. Documentación en ",
      helpLink: { text: "docs.dlocal.com", url: "https://docs.dlocal.com/docs/generate-signature" },
    },
    {
      id: "transKey",
      label: "x-trans-key",
      type: "password",
      placeholder: "j81xh5",
      configKey: "DLOCAL_TRANS_KEY",
      envVar: "DLOCAL_TRANS_KEY",
      helpText: "Clave de transacción que acompaña al login en cada request.",
    },
    {
      id: "secretKey",
      label: "Secret key",
      type: "password",
      configKey: "DLOCAL_SECRET_KEY",
      envVar: "DLOCAL_SECRET_KEY",
      helpText:
        "Secreto con el que se firma cada request: HMAC-SHA256 en hexadecimal de login + fecha + cuerpo.",
    },
    {
      id: "environment",
      label: "Environment",
      type: "text",
      placeholder: "sandbox",
      configKey: "DLOCAL_ENVIRONMENT",
      envVar: "DLOCAL_ENVIRONMENT",
      helpText:
        "Escribí production para cobrar de verdad. Cualquier otro valor usa sandbox.dlocal.com, que solo acepta IPs habilitadas en el dashboard.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testDlocal } = await import("./test");
      return testDlocal;
    },
  },

  actions: [
    {
      slug: "create-payment",
      label: "Create Payment",
      description: "Create a signed dLocal payment and get the redirect URL",
      category: "dLocal",
      stepFunction: "createPaymentStep",
      stepImportPath: "create-payment",
      outputFields: [
        { field: "id", description: "dLocal payment id" },
        { field: "status", description: "PENDING, PAID, REJECTED..." },
        { field: "statusDetail", description: "Detail of the status" },
        { field: "redirectUrl", description: "Where to send the payer" },
        { field: "amount", description: "Charged amount" },
        { field: "currency", description: "Currency code" },
        { field: "orderId", description: "Your order id" },
      ],
      configFields: [
        { key: "amount", label: "Amount", type: "template-input", placeholder: "100.00", required: true },
        { key: "currency", label: "Currency", type: "template-input", placeholder: "COP", required: true },
        { key: "country", label: "Country", type: "template-input", placeholder: "CO", required: true },
        {
          key: "paymentMethodId",
          label: "Payment method id",
          type: "template-input",
          placeholder: "VIS",
          required: true,
          hint: "Card scheme or local method, as listed by /payments-methods",
        },
        {
          key: "paymentMethodFlow",
          label: "Payment method flow",
          type: "template-input",
          placeholder: "REDIRECT",
          required: true,
          hint: "DIRECT or REDIRECT",
        },
        { key: "orderId", label: "Order id", type: "template-input", placeholder: "pedido-1234", required: true },
        { key: "payerName", label: "Payer name", type: "template-input", placeholder: "Ana Pérez", required: true },
        { key: "payerEmail", label: "Payer email", type: "template-input", placeholder: "ana@example.com", required: true },
        { key: "payerDocument", label: "Payer document", type: "template-input", placeholder: "1234567890" },
        { key: "description", label: "Description", type: "template-input", placeholder: "Pedido 1234" },
        { key: "notificationUrl", label: "Notification URL", type: "template-input", placeholder: "https://..." },
        { key: "callbackUrl", label: "Callback URL", type: "template-input", placeholder: "https://..." },
      ],
    },
    {
      slug: "get-payment",
      label: "Get Payment",
      description: "Read a dLocal payment by id",
      category: "dLocal",
      stepFunction: "getPaymentStep",
      stepImportPath: "get-payment",
      outputFields: [
        { field: "status", description: "PENDING, PAID, REJECTED..." },
        { field: "statusDetail", description: "Detail of the status" },
        { field: "amount", description: "Charged amount" },
        { field: "currency", description: "Currency code" },
        { field: "orderId", description: "Your order id" },
      ],
      configFields: [
        {
          key: "paymentId",
          label: "Payment id",
          type: "template-input",
          placeholder: "{{Create Payment.id}}",
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(dlocalPlugin);
