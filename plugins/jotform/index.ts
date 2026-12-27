import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { JotformIcon } from "./icon";

const jotformPlugin: IntegrationPlugin = {
  type: "jotform",
  label: "Jotform",
  description: "Lee los envios de tus formularios con las respuestas ya legibles",

  icon: JotformIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "password",
      placeholder: "tu API key",
      configKey: "apiKey",
      envVar: "JOTFORM_API_KEY",
      helpText: "Sale en Jotform, Settings, API, Create New Key.",
      helpLink: {
        text: "jotform.com/myaccount/api",
        url: "https://www.jotform.com/myaccount/api",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testJotform } = await import("./test");
      return testJotform;
    },
  },

  actions: [
    {
      slug: "list-submissions",
      label: "Listar envios",
      description:
        "Lista los envios de un formulario con las respuestas aplanadas por pregunta.",
      category: "Jotform",
      stepFunction: "listSubmissionsStep",
      stepImportPath: "list-submissions",
      outputFields: [
        { field: "submissions", description: "Envios (id, created, answers)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        {
          key: "formId",
          label: "ID del formulario",
          type: "template-input",
          placeholder: "240123456789012",
          hint: "Sale de la URL del formulario.",
          required: true,
        },
        { key: "limit", label: "Cantidad (max 1000)", type: "template-input", placeholder: "20" },
      ],
    },
    {
      slug: "list-forms",
      label: "Listar formularios",
      description: "Lista los formularios de la cuenta con su ID y cantidad de envios.",
      category: "Jotform",
      stepFunction: "listFormsStep",
      stepImportPath: "list-forms",
      outputFields: [
        { field: "forms", description: "Formularios (id, title, status, count)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [],
    },
  ],
};

registerIntegration(jotformPlugin);
export default jotformPlugin;
