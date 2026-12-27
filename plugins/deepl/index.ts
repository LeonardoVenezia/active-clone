import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { DeeplIcon } from "./icon";

const deeplPlugin: IntegrationPlugin = {
  type: "deepl",
  label: "DeepL",
  description: "Traduce textos entre idiomas con la API de DeepL",

  icon: DeeplIcon,

  formFields: [
    {
      id: "authKey",
      label: "Auth key",
      type: "password",
      placeholder: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx",
      configKey: "authKey",
      envVar: "DEEPL_AUTH_KEY",
      helpText:
        "Sale en tu cuenta de DeepL, API Keys. Las claves que terminan en :fx son del plan free.",
      helpLink: {
        text: "deepl.com/pro-api",
        url: "https://www.deepl.com/pro-api",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testDeepl } = await import("./test");
      return testDeepl;
    },
  },

  actions: [
    {
      slug: "translate-text",
      label: "Traducir texto",
      description:
        "Traduce un texto al idioma que indiques. Detecta el idioma de origen solo si no se lo pasas.",
      category: "DeepL",
      stepFunction: "translateTextStep",
      stepImportPath: "translate-text",
      outputFields: [
        { field: "text", description: "Texto traducido" },
        { field: "detectedSource", description: "Idioma detectado" },
        { field: "characters", description: "Caracteres enviados" },
      ],
      configFields: [
        {
          key: "text",
          label: "Texto",
          type: "template-textarea",
          rows: 6,
          placeholder: "{{Leer producto.name}}",
          required: true,
        },
        {
          key: "targetLang",
          label: "Idioma destino",
          type: "template-input",
          placeholder: "EN",
          hint: "Codigo de dos letras, por ejemplo ES, EN, PT-BR.",
          required: true,
        },
        {
          key: "sourceLang",
          label: "Idioma de origen",
          type: "template-input",
          placeholder: "Vacio lo detecta solo",
        },
      ],
    },
    {
      slug: "get-usage",
      label: "Ver consumo",
      description: "Devuelve cuantos caracteres se usaron y cual es el limite del plan.",
      category: "DeepL",
      stepFunction: "getUsageStep",
      stepImportPath: "get-usage",
      outputFields: [
        { field: "used", description: "Caracteres usados" },
        { field: "limit", description: "Limite del plan" },
      ],
      configFields: [],
    },
  ],
};

registerIntegration(deeplPlugin);
export default deeplPlugin;
