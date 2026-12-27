import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { PayuIcon } from "./icon";

const payuPlugin: IntegrationPlugin = {
  type: "payu",
  label: "PayU LatAm",
  description:
    "Cobros con PayU: link de pago firmado del WebCheckout y consulta de transacciones",

  icon: PayuIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "API key del comercio",
      configKey: "PAYU_API_KEY",
      envVar: "PAYU_API_KEY",
      helpText:
        "API key de PayU LatAm. Está en el panel del comercio, en Configuración técnica. Documentación en ",
      helpLink: {
        text: "developers.payulatam.com",
        url: "https://developers.payulatam.com/latam/es/docs/",
      },
    },
    {
      id: "apiLogin",
      label: "API login",
      type: "text",
      placeholder: "pRRXKOl8ikMmt9u",
      configKey: "PAYU_API_LOGIN",
      envVar: "PAYU_API_LOGIN",
      helpText: "API login del comercio, junto a la API key.",
    },
    {
      id: "merchantId",
      label: "Merchant id",
      type: "text",
      placeholder: "508029",
      configKey: "PAYU_MERCHANT_ID",
      envVar: "PAYU_MERCHANT_ID",
      helpText: "Identificador de comercio, el que va en la firma del WebCheckout.",
    },
    {
      id: "accountId",
      label: "Account id",
      type: "text",
      placeholder: "512321",
      configKey: "PAYU_ACCOUNT_ID",
      envVar: "PAYU_ACCOUNT_ID",
      helpText: "Identificador de la cuenta de PayU que recibe el pago.",
    },
    {
      id: "environment",
      label: "Environment",
      type: "text",
      placeholder: "sandbox",
      configKey: "PAYU_ENVIRONMENT",
      envVar: "PAYU_ENVIRONMENT",
      helpText:
        "Escribí production para cobrar de verdad. Cualquier otro valor usa el sandbox de PayU.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testPayu } = await import("./test");
      return testPayu;
    },
  },

  actions: [
    {
      slug: "create-payment-link",
      label: "Create Payment Link",
      description:
        "Build the signed PayU WebCheckout form: post the returned params to the returned URL",
      category: "PayU LatAm",
      stepFunction: "createPaymentLinkStep",
      stepImportPath: "create-payment-link",
      outputFields: [
        { field: "url", description: "PayU gateway to post the form to" },
        { field: "params", description: "Form fields to post, including the signature" },
        { field: "signature", description: "md5 signature of the payment" },
      ],
      configFields: [
        {
          key: "referenceCode",
          label: "Reference code",
          type: "template-input",
          placeholder: "pedido-1234",
          required: true,
        },
        {
          key: "description",
          label: "Description",
          type: "template-input",
          placeholder: "Pedido 1234",
          required: true,
        },
        {
          key: "amount",
          label: "Amount",
          type: "template-input",
          placeholder: "50000",
          required: true,
          hint: "In currency units; sent with two decimals",
        },
        {
          key: "currency",
          label: "Currency",
          type: "template-input",
          placeholder: "COP",
        },
        {
          key: "buyerEmail",
          label: "Buyer email",
          type: "template-input",
          placeholder: "comprador@example.com",
        },
        {
          key: "responseUrl",
          label: "Response URL",
          type: "template-input",
          placeholder: "https://tu-sitio.com/pago/retorno",
        },
        {
          key: "confirmationUrl",
          label: "Confirmation URL",
          type: "template-input",
          placeholder: "https://tu-sitio.com/api/payu/confirmacion",
          hint: "Where PayU posts the confirmation, server to server",
        },
      ],
    },
    {
      slug: "get-transaction",
      label: "Get Transaction",
      description: "Read a PayU transaction by id",
      category: "PayU LatAm",
      stepFunction: "getTransactionStep",
      stepImportPath: "get-transaction",
      outputFields: [
        { field: "state", description: "APPROVED, DECLINED, PENDING..." },
        { field: "responseCode", description: "PayU response code" },
        { field: "referenceCode", description: "Your reference" },
        { field: "value", description: "Transaction value" },
        { field: "authorizationCode", description: "Authorization code" },
      ],
      configFields: [
        {
          key: "transactionId",
          label: "Transaction id",
          type: "template-input",
          placeholder: "{{Create Payment Link.transactionId}}",
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(payuPlugin);

export default payuPlugin;
