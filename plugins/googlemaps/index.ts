import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { GooglemapsIcon } from "./icon";

const googlemapsPlugin: IntegrationPlugin = {
  type: "googlemaps",
  label: "Google Maps",
  description:
    "Valida direcciones de envio y calcula distancia y tiempo entre dos puntos",

  icon: GooglemapsIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "AIza...",
      configKey: "apiKey",
      envVar: "GOOGLEMAPS_API_KEY",
      helpText:
        "Se crea en Google Cloud, APIs y servicios, Credenciales. Hay que habilitar Geocoding API y Distance Matrix API.",
      helpLink: {
        text: "console.cloud.google.com/google/maps-apis",
        url: "https://console.cloud.google.com/google/maps-apis",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testGooglemaps } = await import("./test");
      return testGooglemaps;
    },
  },

  actions: [
    {
      slug: "geocode-address",
      label: "Validar direccion",
      description:
        "Convierte una direccion en direccion normalizada, coordenadas, ciudad, provincia y codigo postal. Si Google no la encuentra, falla con el motivo.",
      category: "Google Maps",
      stepFunction: "geocodeAddressStep",
      stepImportPath: "geocode-address",
      outputFields: [
        { field: "formattedAddress", description: "Direccion normalizada" },
        { field: "lat", description: "Latitud" },
        { field: "lng", description: "Longitud" },
        { field: "city", description: "Ciudad" },
        { field: "postalCode", description: "Codigo postal" },
      ],
      configFields: [
        {
          key: "address",
          label: "Direccion",
          type: "template-input",
          placeholder: "Av. Corrientes 1234, CABA",
          required: true,
        },
        {
          key: "country",
          label: "Pais (codigo)",
          type: "template-input",
          placeholder: "ar",
          hint: "Dos letras, para sesgar la busqueda.",
        },
      ],
    },
    {
      slug: "travel-distance",
      label: "Distancia y tiempo",
      description: "Calcula cuantos metros y cuantos minutos hay entre dos puntos.",
      category: "Google Maps",
      stepFunction: "travelDistanceStep",
      stepImportPath: "travel-distance",
      outputFields: [
        { field: "meters", description: "Distancia en metros" },
        { field: "durationSeconds", description: "Tiempo en segundos" },
        { field: "from", description: "Origen normalizado" },
        { field: "to", description: "Destino normalizado" },
      ],
      configFields: [
        { key: "origin", label: "Origen", type: "template-input", placeholder: "Av. Corrientes 1234, CABA", required: true },
        { key: "destination", label: "Destino", type: "template-input", placeholder: "Av. Santa Fe 5678, CABA", required: true },
        {
          key: "mode",
          label: "Modo",
          type: "select",
          options: [
            { value: "driving", label: "Auto" },
            { value: "walking", label: "A pie" },
            { value: "bicycling", label: "Bicicleta" },
            { value: "transit", label: "Transporte publico" },
          ],
          defaultValue: "driving",
        },
      ],
    },
  ],
};

registerIntegration(googlemapsPlugin);
export default googlemapsPlugin;
