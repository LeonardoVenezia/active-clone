import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { PaypalIcon } from "./icon";

const text = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const paypalPlugin: IntegrationPlugin = {
  type: "paypal",
  label: "PayPal",
  description:
    "Cobros con PayPal: crear orden, capturarla, leerla y reembolsar. Tiene sandbox para probar sin plata real",
  icon: PaypalIcon,

  formFields: [
    {
      id: "clientId",
      label: "Client ID",
      type: "text",
      placeholder: "AXk...",
      configKey: "clientId",
      envVar: "PAYPAL_CLIENT_ID",
      helpText:
        "Sale en developer.paypal.com, en la app de REST API. El de sandbox y el de live son distintos.",
      helpLink: {
        text: "developer.paypal.com",
        url: "https://developer.paypal.com/dashboard/applications",
      },
    },
    {
      id: "clientSecret",
      label: "Client secret",
      type: "password",
      placeholder: "secret",
      configKey: "clientSecret",
      envVar: "PAYPAL_CLIENT_SECRET",
    },
    {
      id: "env",
      label: "Entorno",
      type: "text",
      placeholder: "sandbox",
      configKey: "env",
      envVar: "PAYPAL_ENV",
      helpText: "sandbox o live. Si lo dejas vacio usa sandbox, para no cobrar de verdad por error.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testPaypal } = await import("./test");
      return testPaypal;
    },
  },

  actions: [
    {
      slug: "create-order",
      label: "Crear orden",
      description:
        "Crea una orden para cobrar. Devuelve el link de aprobacion que hay que mandarle al comprador.",
      category: "PayPal",
      stepFunction: "createOrderStep",
      stepImportPath: "create-order",
      outputFields: [
        { field: "id", description: "Id de la orden" },
        { field: "approveUrl", description: "Link para que el comprador apruebe" },
        { field: "status", description: "Estado" },
      ],
      configFields: [
        text("amount", "Monto", "45.99", true),
        text("currency", "Moneda", "USD", true),
        text("description", "Descripcion", "Pedido 1042"),
        text("reference", "Referencia propia", "orden-1042"),
      ],
    },
    {
      slug: "capture-order",
      label: "Capturar orden",
      description:
        "Cobra una orden que el comprador ya aprobo. Devuelve el id de la captura, que es lo que se reembolsa.",
      category: "PayPal",
      stepFunction: "captureOrderStep",
      stepImportPath: "capture-order",
      outputFields: [
        { field: "status", description: "Estado despues de capturar" },
        { field: "captureId", description: "Id de la captura" },
      ],
      configFields: [
        text("orderId", "Id de la orden", "{{Crear orden.id}}", true),
      ],
    },
    {
      slug: "get-order",
      label: "Leer orden",
      description: "Lee una orden por su id, con estado, monto y captura.",
      category: "PayPal",
      stepFunction: "getOrderStep",
      stepImportPath: "get-order",
      outputFields: [
        { field: "status", description: "Estado" },
        { field: "amount", description: "Monto" },
      ],
      configFields: [
        text("orderId", "Id de la orden", "{{Crear orden.id}}", true),
      ],
    },
    {
      slug: "refund-capture",
      label: "Reembolsar",
      description:
        "Devuelve el total de una captura. Sin monto: PayPal reembolsa todo lo cobrado.",
      category: "PayPal",
      stepFunction: "refundCaptureStep",
      stepImportPath: "refund-capture",
      outputFields: [
        { field: "id", description: "Id del reembolso" },
        { field: "status", description: "Estado" },
        { field: "amount", description: "Monto devuelto" },
      ],
      configFields: [
        text("captureId", "Id de la captura", "{{Capturar orden.captureId}}", true),
      ],
    },
  ],
};

registerIntegration(paypalPlugin);
export default paypalPlugin;
