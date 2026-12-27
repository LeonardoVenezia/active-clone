import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ConektaIcon } from "./icon";

const conektaPlugin: IntegrationPlugin = {
  type: "conekta",
  label: "Conekta",
  description:
    "Cobros con Conekta: crear la orden, consultarla y reembolsarla",

  icon: ConektaIcon,

  formFields: [
    {
      id: "privateKey",
      label: "Private key",
      type: "password",
      placeholder: "key_...",
      configKey: "CONEKTA_PRIVATE_KEY",
      envVar: "CONEKTA_PRIVATE_KEY",
      helpText:
        "Llave privada de tu cuenta (la de pruebas empieza con key_test_). Está en el panel de Conekta, en Developers > API keys. Documentación en ",
      helpLink: {
        text: "developers.conekta.com",
        url: "https://developers.conekta.com/docs",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testConekta } = await import("./test");
      return testConekta;
    },
  },

  actions: [
    {
      slug: "create-order",
      label: "Create Order",
      description:
        "Create a Conekta order and get its id, status and checkout link",
      category: "Conekta",
      stepFunction: "createOrderStep",
      stepImportPath: "create-order",
      outputFields: [
        { field: "id", description: "Order id" },
        { field: "status", description: "Order status" },
        { field: "amount", description: "Order amount in cents" },
        { field: "currency", description: "Currency" },
        { field: "paymentStatus", description: "Payment status" },
        { field: "checkoutUrl", description: "Checkout link, when Conekta returns one" },
      ],
      configFields: [
        {
          key: "name",
          label: "Product name",
          type: "template-input",
          placeholder: "Producto",
          example: "Producto",
          required: true,
        },
        {
          key: "unitPrice",
          label: "Unit price",
          type: "template-input",
          placeholder: "199.00",
          example: "199.00",
          required: true,
          hint: "In currency units; it is converted to cents",
        },
        {
          key: "quantity",
          label: "Quantity",
          type: "template-input",
          placeholder: "1",
        },
        {
          key: "currency",
          label: "Currency",
          type: "template-input",
          placeholder: "MXN",
        },
        {
          key: "customerName",
          label: "Customer name",
          type: "template-input",
          placeholder: "Nombre",
          required: true,
        },
        {
          key: "customerEmail",
          label: "Customer email",
          type: "template-input",
          placeholder: "comprador@example.com",
          required: true,
        },
        {
          key: "customerPhone",
          label: "Customer phone",
          type: "template-input",
          placeholder: "+525512345678",
        },
        {
          key: "paymentType",
          label: "Payment type",
          type: "select",
          options: [
            { value: "cash", label: "Efectivo (OXXO)" },
            { value: "spei", label: "SPEI" },
            { value: "card", label: "Tarjeta" },
          ],
          defaultValue: "cash",
        },
        {
          key: "cardToken",
          label: "Card token",
          type: "template-input",
          placeholder: "{{token de Conekta.js}}",
          hint: "Only for card payments: the token is created on the client with Conekta.js",
          showWhen: { field: "paymentType", equals: "card" },
        },
      ],
    },
    {
      slug: "get-order",
      label: "Get Order",
      description: "Read a Conekta order by id",
      category: "Conekta",
      stepFunction: "getOrderStep",
      stepImportPath: "get-order",
      outputFields: [
        { field: "id", description: "Order id" },
        { field: "status", description: "Order status" },
        { field: "amount", description: "Order amount in cents" },
        { field: "paymentStatus", description: "Payment status" },
      ],
      configFields: [
        {
          key: "orderId",
          label: "Order id",
          type: "template-input",
          placeholder: "{{Create Order.id}}",
          required: true,
        },
      ],
    },
    {
      slug: "refund-order",
      label: "Refund Order",
      description: "Refund all or part of a paid Conekta order",
      category: "Conekta",
      stepFunction: "refundOrderStep",
      stepImportPath: "refund-order",
      outputFields: [
        { field: "refundId", description: "Refund id" },
        { field: "amount", description: "Refunded amount in cents" },
        { field: "status", description: "Refund status" },
      ],
      configFields: [
        {
          key: "orderId",
          label: "Order id",
          type: "template-input",
          placeholder: "{{Create Order.id}}",
          required: true,
        },
        {
          key: "amount",
          label: "Amount",
          type: "template-input",
          placeholder: "199.00",
          required: true,
          hint: "In currency units; it is converted to cents",
        },
        {
          key: "reason",
          label: "Reason",
          type: "template-input",
          placeholder: "Devolución",
        },
      ],
    },
  ],
};

registerIntegration(conektaPlugin);

export default conektaPlugin;
