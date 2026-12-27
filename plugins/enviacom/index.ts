import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { EnviacomIcon } from "./icon";

const text = (key: string, label: string, placeholder: string, required = false) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const originGroup = {
  type: "group" as const,
  label: "Origen (quien despacha)",
  defaultExpanded: true,
  fields: [
    text("originName", "Nombre", "Deposito Mi Tienda", true),
    text("originPhone", "Telefono", "+52 8180000000", true),
    text("originStreet", "Calle", "Av. Benito Juarez", true),
    text("originNumber", "Numero", "123"),
    text("originCity", "Ciudad", "Monterrey", true),
    text("originState", "Provincia o estado", "NL"),
    text("originCountry", "Pais (dos letras)", "MX", true),
    text("originPostalCode", "Codigo postal", "64060", true),
  ],
};

const destinationGroup = {
  type: "group" as const,
  label: "Destino (quien recibe)",
  defaultExpanded: true,
  fields: [
    text("destinationName", "Nombre", "{{Leer pedido.customerName}}", true),
    text("destinationPhone", "Telefono", "{{Leer pedido.phone}}", true),
    text("destinationStreet", "Calle", "Insurgentes Sur", true),
    text("destinationNumber", "Numero", "456"),
    text("destinationCity", "Ciudad", "Ciudad de Mexico", true),
    text("destinationState", "Provincia o estado", "CX"),
    text("destinationCountry", "Pais (dos letras)", "MX", true),
    text("destinationPostalCode", "Codigo postal", "03100", true),
  ],
};

const packageGroup = {
  type: "group" as const,
  label: "Paquete",
  defaultExpanded: true,
  fields: [
    text("content", "Contenido", "Remeras", true),
    text("amount", "Cantidad de bultos", "1"),
    text("declaredValue", "Valor declarado", "1200"),
    text("weight", "Peso en kg", "2.5", true),
    text("length", "Largo en cm", "30", true),
    text("width", "Ancho en cm", "20", true),
    text("height", "Alto en cm", "10", true),
  ],
};

const enviacomPlugin: IntegrationPlugin = {
  type: "enviacom",
  label: "Envia.com",
  description:
    "Cotiza, genera guias y rastrea envios con mas de 100 paqueterias desde una sola conexion",

  icon: EnviacomIcon,

  formFields: [
    {
      id: "token",
      label: "Token de la cuenta",
      type: "password",
      placeholder: "token de Envia",
      configKey: "token",
      envVar: "ENVIA_TOKEN",
      helpText:
        "Sale en tu cuenta de Envia.com, en la seccion de API. La cuenta de prueba tiene su propio token.",
      helpLink: {
        text: "docs.envia.com",
        url: "https://docs.envia.com",
      },
    },
    {
      id: "env",
      label: "Entorno",
      type: "text",
      placeholder: "production",
      configKey: "env",
      envVar: "ENVIA_ENV",
      helpText:
        "production o test. En test las guias no sirven para despachar y usa el token de prueba.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testEnviacom } = await import("./test");
      return testEnviacom;
    },
  },

  actions: [
    {
      slug: "quote-rates",
      label: "Cotizar envio",
      description:
        "Cotiza una ruta con una paqueteria y devuelve precio y plazo por servicio. Se llama una vez por paqueteria.",
      category: "Envia.com",
      stepFunction: "quoteRatesStep",
      stepImportPath: "quote-rates",
      outputFields: [
        { field: "rates", description: "Servicios (carrier, service, totalPrice, deliveryEstimate)" },
        { field: "count", description: "Cuantos servicios volvieron" },
        { field: "cheapest", description: "El servicio mas barato" },
      ],
      configFields: [
        originGroup,
        destinationGroup,
        packageGroup,
        text("carrier", "Paqueteria", "dhl", true),
      ],
    },
    {
      slug: "create-label",
      label: "Generar guia",
      description:
        "Compra la guia con la paqueteria y el servicio elegidos y devuelve numero de rastreo y PDF. Ojo: descuenta saldo de la cuenta de Envia.",
      category: "Envia.com",
      stepFunction: "createLabelStep",
      stepImportPath: "create-label",
      outputFields: [
        { field: "labels", description: "Guias (trackingNumber, label, trackUrl, totalPrice)" },
        { field: "count", description: "Cuantas guias se generaron" },
      ],
      configFields: [
        originGroup,
        destinationGroup,
        packageGroup,
        text("carrier", "Paqueteria", "dhl", true),
        text("service", "Servicio", "{{Cotizar envio.cheapest.service}}", true),
        {
          key: "printFormat",
          label: "Formato de impresion",
          type: "template-input",
          placeholder: "PDF",
          hint: "Envia distingue mayusculas: PDF o ZPL.",
        },
        {
          key: "printSize",
          label: "Tamano de etiqueta",
          type: "template-input",
          placeholder: "STOCK_4X6",
          hint: "Por defecto STOCK_4X6.",
        },
      ],
    },
    {
      slug: "track-shipment",
      label: "Rastrear envio",
      description:
        "Devuelve estado, fecha estimada e historial de eventos de uno o varios envios, solo con el numero de rastreo.",
      category: "Envia.com",
      stepFunction: "trackShipmentStep",
      stepImportPath: "track-shipment",
      outputFields: [
        { field: "shipments", description: "Envios (trackingNumber, status, events)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        {
          key: "trackingNumbers",
          label: "Numeros de rastreo",
          type: "template-input",
          placeholder: "7000000001, 7000000002",
          hint: "Separados por coma.",
          required: true,
        },
      ],
    },
    {
      slug: "cancel-shipment",
      label: "Cancelar guia",
      description:
        "Cancela una guia que no se va a usar y devuelve el saldo. Si la paqueteria ya la escaneo, Envia la rechaza.",
      category: "Envia.com",
      stepFunction: "cancelShipmentStep",
      stepImportPath: "cancel-shipment",
      outputFields: [
        { field: "refundedAmount", description: "Monto devuelto" },
        { field: "balanceReturned", description: "true si volvio el saldo" },
      ],
      configFields: [
        text("carrier", "Paqueteria", "dhl", true),
        text("trackingNumber", "Numero de rastreo", "{{Generar guia.labels[0].trackingNumber}}", true),
      ],
    },
  ],
};

registerIntegration(enviacomPlugin);
export default enviacomPlugin;
