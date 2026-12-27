import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { ClickupIcon } from "./icon";

const clickupPlugin: IntegrationPlugin = {
  type: "clickup",
  label: "ClickUp",
  description: "Crea tareas en una lista de ClickUp y lista las que ya estan",

  icon: ClickupIcon,

  formFields: [
    {
      id: "apiToken",
      label: "Personal API token",
      type: "password",
      placeholder: "pk_...",
      configKey: "apiToken",
      envVar: "CLICKUP_API_TOKEN",
      helpText:
        "Se genera en ClickUp, avatar, Settings, Apps, Generate API token.",
      helpLink: {
        text: "app.clickup.com/settings/apps",
        url: "https://app.clickup.com/settings/apps",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testClickup } = await import("./test");
      return testClickup;
    },
  },

  actions: [
    {
      slug: "create-task",
      label: "Crear tarea",
      description: "Crea una tarea en una lista, con descripcion y fecha limite opcionales.",
      category: "ClickUp",
      stepFunction: "createTaskStep",
      stepImportPath: "create-task",
      outputFields: [
        { field: "id", description: "ID de la tarea" },
        { field: "name", description: "Nombre" },
        { field: "url", description: "Link para abrirla" },
      ],
      configFields: [
        {
          key: "listId",
          label: "ID de la lista",
          type: "template-input",
          placeholder: "Sale de la URL de la lista",
          required: true,
        },
        { key: "name", label: "Nombre", type: "template-input", placeholder: "Preparar pedido {{Leer pedido.number}}", required: true },
        { key: "description", label: "Descripcion", type: "template-textarea", rows: 4 },
        {
          key: "dueDate",
          label: "Fecha limite (epoch ms)",
          type: "template-input",
          placeholder: "1798761600000",
          hint: "Milisegundos desde 1970. Vacio la deja sin fecha.",
        },
      ],
    },
    {
      slug: "list-tasks",
      label: "Listar tareas",
      description: "Lista las tareas de una lista con estado, responsables y link.",
      category: "ClickUp",
      stepFunction: "listTasksStep",
      stepImportPath: "list-tasks",
      outputFields: [
        { field: "tasks", description: "Tareas (id, name, status, assignees, url)" },
        { field: "count", description: "Cuantas volvieron" },
      ],
      configFields: [
        { key: "listId", label: "ID de la lista", type: "template-input", required: true },
      ],
    },
  ],
};

registerIntegration(clickupPlugin);
export default clickupPlugin;
