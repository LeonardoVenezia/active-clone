import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ElevenlabsIcon } from "./icon";

const elevenlabsPlugin: IntegrationPlugin = {
  type: "elevenlabs",
  label: "ElevenLabs",
  description: "Convierte texto en audio con las voces de tu cuenta de ElevenLabs",

  icon: ElevenlabsIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "sk_...",
      configKey: "apiKey",
      envVar: "ELEVENLABS_API_KEY",
      helpText: "Sale en ElevenLabs, perfil, API Keys.",
      helpLink: {
        text: "elevenlabs.io/app/settings/api-keys",
        url: "https://elevenlabs.io/app/settings/api-keys",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testElevenlabs } = await import("./test");
      return testElevenlabs;
    },
  },

  actions: [
    {
      slug: "text-to-speech",
      label: "Texto a audio",
      description:
        "Genera un audio MP3 desde un texto (hasta 5000 caracteres) y lo devuelve en base64.",
      category: "ElevenLabs",
      stepFunction: "textToSpeechStep",
      stepImportPath: "text-to-speech",
      outputFields: [
        { field: "audioBase64", description: "Audio MP3 en base64" },
        { field: "mimeType", description: "Tipo de audio" },
        { field: "characters", description: "Caracteres sintetizados" },
      ],
      configFields: [
        {
          key: "text",
          label: "Texto",
          type: "template-textarea",
          rows: 6,
          placeholder: "{{Leer pedido.resumen}}",
          required: true,
        },
        {
          key: "voiceId",
          label: "ID de la voz",
          type: "template-input",
          placeholder: "Sale de Listar voces",
          required: true,
        },
        {
          key: "modelId",
          label: "Modelo",
          type: "template-input",
          placeholder: "eleven_multilingual_v2",
        },
      ],
    },
    {
      slug: "list-voices",
      label: "Listar voces",
      description: "Lista las voces disponibles con su ID y categoria.",
      category: "ElevenLabs",
      stepFunction: "listVoicesStep",
      stepImportPath: "list-voices",
      outputFields: [
        { field: "voices", description: "Voces (id, name, category)" },
        { field: "count", description: "Cuantas volvieron" },
      ],
      configFields: [],
    },
  ],
};

registerIntegration(elevenlabsPlugin);
export default elevenlabsPlugin;
