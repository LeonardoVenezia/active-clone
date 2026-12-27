import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { TransbankIcon } from "./icon";

const transbankPlugin: IntegrationPlugin = {
  type: "transbank",
  label: "Transbank Webpay",
  description:
    "Cobros con Webpay Plus: crear transacción, confirmar el pago, consultar y reembolsar",

  icon: TransbankIcon,

  formFields: [
    {
      id: "commerceCode",
      label: "Commerce code",
      type: "text",
      placeholder: "597055555532",
      configKey: "TRANSBANK_COMMERCE_CODE",
      envVar: "TRANSBANK_COMMERCE_CODE",
      helpText:
        "Código de comercio de Webpay Plus. El de integración de Transbank es público; el de producción lo entrega Transbank al afiliar el comercio. Documentación en ",
      helpLink: {
        text: "transbankdevelopers.cl",
        url: "https://transbankdevelopers.cl/",
      },
    },
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "Llave secreta del comercio",
      configKey: "TRANSBANK_API_KEY",
      envVar: "TRANSBANK_API_KEY",
      helpText:
        "Llave secreta que acompaña al código de comercio. Se genera en el portal de Transbank.",
    },
    {
      id: "environment",
      label: "Environment",
      type: "text",
      placeholder: "integration",
      configKey: "TRANSBANK_ENVIRONMENT",
      envVar: "TRANSBANK_ENVIRONMENT",
      helpText:
        "Escribí production para cobrar de verdad. Cualquier otro valor usa el entorno de integración de Transbank.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testTransbank } = await import("./test");
      return testTransbank;
    },
  },

  actions: [
    {
      slug: "create-transaction",
      label: "Create Transaction",
      description:
        "Start a Webpay Plus payment and get the URL to send the buyer to",
      category: "Transbank Webpay",
      stepFunction: "createTransactionStep",
      stepImportPath: "create-transaction",
      outputFields: [
        { field: "token", description: "Transaction token (ws token)" },
        { field: "url", description: "Webpay payment page to redirect the buyer to" },
        { field: "buyOrder", description: "Your buy order" },
      ],
      configFields: [
        {
          key: "buyOrder",
          label: "Buy order",
          type: "template-input",
          placeholder: "orden-1234",
          example: "orden-1234",
          required: true,
        },
        {
          key: "sessionId",
          label: "Session ID",
          type: "template-input",
          placeholder: "sesion-1234",
          example: "sesion-1234",
          required: true,
        },
        {
          key: "amount",
          label: "Amount (CLP)",
          type: "template-input",
          placeholder: "10000",
          example: "10000",
          required: true,
        },
        {
          key: "returnUrl",
          label: "Return URL",
          type: "template-input",
          placeholder: "https://tu-sitio.com/webpay/retorno",
          example: "https://tu-sitio.com/webpay/retorno",
          required: true,
          hint: "Must be https and reachable by Transbank",
        },
      ],
    },
    {
      slug: "commit-transaction",
      label: "Confirm Transaction",
      description:
        "Confirm the payment after the buyer comes back from Webpay. This is what actually charges the card.",
      category: "Transbank Webpay",
      stepFunction: "commitTransactionStep",
      stepImportPath: "commit-transaction",
      outputFields: [
        { field: "status", description: "AUTHORIZED, FAILED, NULLIFIED..." },
        { field: "amount", description: "Charged amount" },
        { field: "authorizationCode", description: "Authorization code" },
        { field: "responseCode", description: "0 when approved" },
        { field: "cardNumber", description: "Last four digits of the card" },
        { field: "paymentTypeCode", description: "Credit, debit or installments" },
      ],
      configFields: [
        {
          key: "token",
          label: "Token",
          type: "template-input",
          placeholder: "{{Create Transaction.token}}",
          example: "{{Create Transaction.token}}",
          required: true,
          hint: "Transbank sends it back as token_ws in the return URL",
        },
      ],
    },
    {
      slug: "get-transaction",
      label: "Get Transaction",
      description: "Read the current state of a Webpay Plus transaction",
      category: "Transbank Webpay",
      stepFunction: "getTransactionStep",
      stepImportPath: "get-transaction",
      outputFields: [
        { field: "status", description: "AUTHORIZED, FAILED, NULLIFIED..." },
        { field: "amount", description: "Charged amount" },
        { field: "responseCode", description: "0 when approved" },
        { field: "authorizationCode", description: "Authorization code" },
      ],
      configFields: [
        {
          key: "token",
          label: "Token",
          type: "template-input",
          placeholder: "{{Create Transaction.token}}",
          example: "{{Create Transaction.token}}",
          required: true,
        },
      ],
    },
    {
      slug: "refund-transaction",
      label: "Refund Transaction",
      description: "Refund all or part of a confirmed Webpay Plus payment",
      category: "Transbank Webpay",
      stepFunction: "refundTransactionStep",
      stepImportPath: "refund-transaction",
      outputFields: [
        { field: "type", description: "REVERSED for a same-day reversal, NULLIFIED for a refund" },
        { field: "nullifiedAmount", description: "Refunded amount" },
        { field: "balance", description: "Amount left unrefunded" },
        { field: "authorizationCode", description: "Authorization code of the refund" },
        { field: "responseCode", description: "0 when the refund went through" },
      ],
      configFields: [
        {
          key: "token",
          label: "Token",
          type: "template-input",
          placeholder: "{{Create Transaction.token}}",
          example: "{{Create Transaction.token}}",
          required: true,
        },
        {
          key: "amount",
          label: "Amount (CLP)",
          type: "template-input",
          placeholder: "10000",
          example: "10000",
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(transbankPlugin);

export default transbankPlugin;
