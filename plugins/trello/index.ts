import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { TrelloIcon } from "./icon";

const trelloPlugin: IntegrationPlugin = {
  type: "trello",
  label: "Trello",
  description: "Crea, mueve y lee tarjetas de tus tableros de Trello",

  icon: TrelloIcon,

  formFields: [
    {
      id: "apiKey",
      label: "API key",
      type: "text",
      placeholder: "32 caracteres",
      configKey: "apiKey",
      envVar: "TRELLO_API_KEY",
      helpText:
        "Se genera en trello.com/power-ups/admin, creando un Power-Up propio (la key aparece en API key).",
      helpLink: {
        text: "trello.com/power-ups/admin",
        url: "https://trello.com/power-ups/admin",
      },
    },
    {
      id: "token",
      label: "Token",
      type: "password",
      placeholder: "token del usuario",
      configKey: "token",
      envVar: "TRELLO_TOKEN",
      helpText:
        "Con la API key a mano, abrir trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&key=TU_KEY y copiar el token.",
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testTrello } = await import("./test");
      return testTrello;
    },
  },

  actions: [
    {
      slug: "create-card",
      label: "Crear tarjeta",
      description: "Crea una tarjeta en una lista, con descripcion y fecha opcionales.",
      category: "Trello",
      stepFunction: "createCardStep",
      stepImportPath: "create-card",
      outputFields: [
        { field: "id", description: "ID de la tarjeta" },
        { field: "name", description: "Titulo" },
        { field: "url", description: "Link para abrirla" },
      ],
      configFields: [
        {
          key: "listId",
          label: "ID de la lista",
          type: "template-input",
          placeholder: "Sale de la URL del tablero",
          hint: "En la URL del tablero, el ID de la lista esta en ?idList= o al abrir la lista.",
          required: true,
        },
        { key: "name", label: "Titulo", type: "template-input", placeholder: "Pedido {{Leer pedido.number}}", required: true },
        { key: "desc", label: "Descripcion", type: "template-textarea", rows: 4 },
        { key: "due", label: "Fecha limite", type: "template-input", placeholder: "2026-12-30T18:00:00Z" },
      ],
    },
    {
      slug: "move-card",
      label: "Mover tarjeta",
      description: "Mueve una tarjeta a otra lista del mismo tablero.",
      category: "Trello",
      stepFunction: "moveCardStep",
      stepImportPath: "move-card",
      outputFields: [
        { field: "id", description: "ID de la tarjeta" },
        { field: "listId", description: "Lista destino" },
      ],
      configFields: [
        { key: "cardId", label: "ID de la tarjeta", type: "template-input", placeholder: "{{Crear tarjeta.id}}", required: true },
        { key: "listId", label: "Lista destino", type: "template-input", required: true },
      ],
    },
    {
      slug: "list-cards",
      label: "Listar tarjetas",
      description: "Lista las tarjetas de una lista con titulo, descripcion, fecha y link.",
      category: "Trello",
      stepFunction: "listCardsStep",
      stepImportPath: "list-cards",
      outputFields: [
        { field: "cards", description: "Tarjetas (id, name, desc, due, url)" },
        { field: "count", description: "Cuantas volvieron" },
      ],
      configFields: [
        { key: "listId", label: "ID de la lista", type: "template-input", required: true },
      ],
    },
  ],
};

registerIntegration(trelloPlugin);
export default trelloPlugin;
