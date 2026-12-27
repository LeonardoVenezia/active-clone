import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { WompiIcon } from "./icon";

const wompiPlugin: IntegrationPlugin = {
  type: "wompi",
  label: "Wompi",
  description:
    "Cobros con Wompi: crear la transacción firmada y consultar su estado",

  icon: WompiIcon,

  formFields: [
    {
      id: "publicKey",
      label: "Public key",
      type: "text",
      placeholder: "pub_test_...",
      configKey: "WOMPI_PUBLIC_KEY",
      envVar: "WOMPI_PUBLIC_KEY",
      helpText:
        "Llave pública del comercio (pub_test_ en pruebas). Se usa para consultar transacciones. Documentación en ",
      helpLink: { text: "docs.wompi.co", url: "https://docs.wompi.co/" },
    },
    {
      id: "privateKey",
      label: "Private key",
      type: "password",
      placeholder: "prv_test_...",
      configKey: "WOMPI_PRIVATE_KEY",
      envVar: "WOMPI_PRIVATE_KEY",
      helpText: "Llave privada del comercio, para crear transacciones.",
    },
    {
      id: "integritySecret",
      label: "Integrity secret",
      type: "password",
      placeholder: "prod_integrity_... o test_integrity_...",
      configKey: "WOMPI_INTEGRITY_SECRET",
      envVar: "WOMPI_INTEGRITY_SECRET",
      helpText:
        "Secreto de integridad del comercio: con él se firma cada cobro (sha256 de referencia + monto + moneda).",
    },
    {
      id: "environment",
      label: "Environment",
      type: "text",
      placeholder: "sandbox",
      configKey: "WOMPI_ENVIRONMENT",
      envVar: "WOMPI_ENVIRONMENT",
      helpText:
        "Escribí production para cobrar de verdad. Cualquier otro valor usa el sandbox de Wompi.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testWompi } = await import("./test");
      return testWompi;
    },
  },

  actions: [
    {
      slug: "create-transaction",
      label: "Create Transaction",
      description:
        "Charge a card token with Wompi, signing the request with the integrity secret",
      category: "Wompi",
      stepFunction: "createTransactionStep",
      stepImportPath: "create-transaction",
      outputFields: [
        { field: "id", description: "Transaction id" },
        { field: "status", description: "APPROVED, DECLINED, PENDING..." },
        { field: "reference", description: "Your reference" },
        { field: "amountInCents", description: "Charged amount in cents" },
        { field: "statusMessage", description: "Message from the network" },
      ],
      configFields: [
        {
          key: "reference",
          label: "Reference",
          type: "template-input",
          placeholder: "pedido-1234",
          required: true,
        },
        {
          key: "amountInCents",
          label: "Amount in cents",
          type: "template-input",
          placeholder: "5000000",
          required: true,
          hint: "Whole number of cents, no separators",
        },
        {
          key: "currency",
          label: "Currency",
          type: "template-input",
          placeholder: "COP",
        },
        {
          key: "customerEmail",
          label: "Customer email",
          type: "template-input",
          placeholder: "comprador@example.com",
          required: true,
        },
        {
          key: "cardToken",
          label: "Card token",
          type: "template-input",
          placeholder: "{{token de Wompi Checkout}}",
          required: true,
          hint: "Created on the client by Wompi Checkout",
        },
        {
          key: "installments",
          label: "Installments",
          type: "template-input",
          placeholder: "1",
        },
      ],
    },
    {
      slug: "get-transaction",
      label: "Get Transaction",
      description: "Read a Wompi transaction by id",
      category: "Wompi",
      stepFunction: "getTransactionStep",
      stepImportPath: "get-transaction",
      outputFields: [
        { field: "status", description: "APPROVED, DECLINED, PENDING..." },
        { field: "reference", description: "Your reference" },
        { field: "amountInCents", description: "Amount in cents" },
      ],
      configFields: [
        {
          key: "transactionId",
          label: "Transaction id",
          type: "template-input",
          placeholder: "{{Create Transaction.id}}",
          required: true,
        },
      ],
    },
  ],
};

registerIntegration(wompiPlugin);

export default wompiPlugin;
