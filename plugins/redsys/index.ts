import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { RedsysIcon } from "./icon";

const redsysPlugin: IntegrationPlugin = {
  type: "redsys",
  label: "Redsys",
  description:
    "Cobros con el TPV virtual de Redsys: crear el pago firmado y verificar la notificación",

  icon: RedsysIcon,

  formFields: [
    {
      id: "merchantCode",
      label: "Merchant code (FUC)",
      type: "text",
      placeholder: "999008881",
      configKey: "REDSYS_MERCHANT_CODE",
      envVar: "REDSYS_MERCHANT_CODE",
      helpText:
        "Número de comercio de 9 dígitos que asigna el banco al dar de alta el TPV virtual. Documentación en ",
      helpLink: {
        text: "redsys.es",
        url: "https://redsys.es/",
      },
    },
    {
      id: "terminal",
      label: "Terminal",
      type: "text",
      placeholder: "001",
      configKey: "REDSYS_TERMINAL",
      envVar: "REDSYS_TERMINAL",
      helpText: "Número de terminal de 3 dígitos del TPV virtual.",
    },
    {
      id: "secretKey",
      label: "Secret key",
      type: "password",
      placeholder: "Clave secreta del comercio",
      configKey: "REDSYS_SECRET_KEY",
      envVar: "REDSYS_SECRET_KEY",
      helpText:
        "Clave secreta en base64 que entrega el banco para firmar con HMAC SHA-256.",
    },
    {
      id: "environment",
      label: "Environment",
      type: "text",
      placeholder: "sandbox",
      configKey: "REDSYS_ENVIRONMENT",
      envVar: "REDSYS_ENVIRONMENT",
      helpText:
        "Escribí production para cobrar de verdad. Cualquier otro valor usa el entorno de pruebas de Redsys.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testRedsys } = await import("./test");
      return testRedsys;
    },
  },

  actions: [
    {
      slug: "create-payment",
      label: "Create Payment",
      description:
        "Build the signed Redsys payment: post the returned fields to the returned URL to send the buyer to the TPV",
      category: "Redsys",
      stepFunction: "createPaymentStep",
      stepImportPath: "create-payment",
      outputFields: [
        { field: "url", description: "Redsys payment page to post the form to" },
        { field: "signatureVersion", description: "Ds_SignatureVersion" },
        { field: "merchantParameters", description: "Ds_MerchantParameters" },
        { field: "signature", description: "Ds_Signature" },
        { field: "amountInCents", description: "Amount sent to Redsys, in cents" },
      ],
      configFields: [
        {
          key: "order",
          label: "Order",
          type: "template-input",
          placeholder: "1234",
          example: "1234",
          required: true,
          hint: "4 to 12 letters or digits, unique per payment",
        },
        {
          key: "amount",
          label: "Amount (EUR)",
          type: "template-input",
          placeholder: "10.50",
          example: "10.50",
          required: true,
          hint: "Decimal amount; it is converted to cents",
        },
        {
          key: "description",
          label: "Description",
          type: "template-input",
          placeholder: "Pedido 1234",
        },
        {
          key: "urlOk",
          label: "URL OK",
          type: "template-input",
          placeholder: "https://tu-sitio.com/pago/ok",
        },
        {
          key: "urlKo",
          label: "URL KO",
          type: "template-input",
          placeholder: "https://tu-sitio.com/pago/ko",
        },
        {
          key: "merchantUrl",
          label: "Merchant notification URL",
          type: "template-input",
          placeholder: "https://tu-sitio.com/api/redsys/notificacion",
          hint: "Where Redsys posts the result, server to server",
        },
      ],
    },
    {
      slug: "verify-notification",
      label: "Verify Notification",
      description:
        "Check the signature of a Redsys notification and read the result",
      category: "Redsys",
      stepFunction: "verifyNotificationStep",
      stepImportPath: "verify-notification",
      outputFields: [
        { field: "valid", description: "true when the signature matches" },
        { field: "order", description: "Ds_Order" },
        { field: "authorized", description: "true when Ds_Response is 0 to 99" },
        { field: "responseCode", description: "Ds_Response" },
        { field: "amountInCents", description: "Authorized amount in cents" },
        { field: "authorizationCode", description: "Ds_AuthorisationCode" },
      ],
      configFields: [
        {
          key: "merchantParameters",
          label: "Ds_MerchantParameters",
          type: "template-textarea",
          placeholder: "{{trigger.merchantParameters}}",
          rows: 4,
          required: true,
        },
        {
          key: "signature",
          label: "Ds_Signature",
          type: "template-textarea",
          placeholder: "{{trigger.signature}}",
          rows: 3,
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(redsysPlugin);

export default redsysPlugin;
