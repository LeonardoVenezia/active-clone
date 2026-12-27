import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { NotionIcon } from "./icon";

const field = (
  key: string,
  label: string,
  placeholder: string,
  required = false
) => ({
  key,
  label,
  type: "template-input" as const,
  placeholder,
  example: placeholder,
  ...(required ? { required: true } : {}),
});

const notionPlugin: IntegrationPlugin = {
  type: "notion",
  label: "Notion",
  description:
    "Crea y lee paginas de Notion y consulta bases de datos, con una integracion interna",

  icon: NotionIcon,

  formFields: [
    {
      id: "token",
      label: "Token de la integracion",
      type: "password",
      placeholder: "ntn_...",
      configKey: "token",
      envVar: "NOTION_TOKEN",
      helpText:
        "Se crea en Notion, Integraciones, Nueva integracion. Despues hay que compartir cada pagina o base con esa integracion.",
      helpLink: {
        text: "notion.so/my-integrations",
        url: "https://www.notion.so/my-integrations",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testNotion } = await import("./test");
      return testNotion;
    },
  },

  actions: [
    {
      slug: "create-page",
      label: "Crear pagina",
      description:
        "Crea una pagina dentro de otra pagina o como fila de una base de datos, con texto inicial opcional.",
      category: "Notion",
      stepFunction: "createPageStep",
      stepImportPath: "create-page",
      outputFields: [
        { field: "id", description: "ID de la pagina creada" },
        { field: "url", description: "Link para abrirla" },
      ],
      configFields: [
        {
          key: "parentType",
          label: "Donde",
          type: "select",
          options: [
            { value: "page", label: "Dentro de una pagina" },
            { value: "database", label: "Como fila de una base" },
          ],
          defaultValue: "page",
        },
        field(
          "parentId",
          "ID o URL de la pagina o base",
          "1AbC... o la URL de Notion",
          true
        ),
        field("title", "Titulo", "Pedido de {{Cliente.nombre}}"),
        {
          key: "properties",
          label: "Propiedades (JSON)",
          type: "template-textarea",
          rows: 4,
          hint: "Solo para bases de datos. Ejemplo: {\"Estado\": {\"select\": {\"name\": \"Nuevo\"}}}",
        },
        {
          key: "text",
          label: "Texto inicial",
          type: "template-textarea",
          rows: 6,
          hint: "Una linea por parrafo.",
        },
      ],
    },
    {
      slug: "append-blocks",
      label: "Agregar contenido",
      description:
        "Agrega texto o bloques al final de una pagina o de un bloque. Acepta texto simple o bloques de Notion en JSON.",
      category: "Notion",
      stepFunction: "appendBlocksStep",
      stepImportPath: "append-blocks",
      outputFields: [
        { field: "blockId", description: "Donde se agrego" },
        { field: "appended", description: "Cuantos bloques se agregaron" },
      ],
      configFields: [
        field("blockId", "ID o URL de la pagina", "1AbC...", true),
        {
          key: "text",
          label: "Texto",
          type: "template-textarea",
          rows: 6,
          hint: "Una linea por parrafo.",
        },
        {
          key: "blocks",
          label: "Bloques (JSON)",
          type: "template-textarea",
          rows: 4,
          hint: "Opcional. Si lo pasas, tiene prioridad sobre el texto.",
        },
      ],
    },
    {
      slug: "query-database",
      label: "Consultar base",
      description:
        "Consulta una base de datos de Notion con filtros y orden, y devuelve las filas con sus propiedades ya legibles.",
      category: "Notion",
      stepFunction: "queryDatabaseStep",
      stepImportPath: "query-database",
      outputFields: [
        { field: "rows", description: "Filas (id, url, title, properties)" },
        { field: "count", description: "Cuantas filas volvieron" },
        { field: "hasMore", description: "true si hay mas filas" },
      ],
      configFields: [
        field("databaseId", "ID o URL de la base", "1AbC...", true),
        {
          key: "filter",
          label: "Filtro (JSON)",
          type: "template-textarea",
          rows: 4,
          hint: "Formato de la API de Notion: {\"property\": \"Estado\", \"select\": {\"equals\": \"Nuevo\"}}",
        },
        {
          key: "sorts",
          label: "Orden (JSON)",
          type: "template-textarea",
          rows: 3,
          hint: "Ejemplo: [{\"property\": \"Fecha\", \"direction\": \"descending\"}]",
        },
        field("pageSize", "Cantidad (max 100)", "25"),
      ],
    },
    {
      slug: "read-page",
      label: "Leer pagina",
      description:
        "Lee una pagina y devuelve su contenido como texto plano, incluidas las subpaginas de primer y segundo nivel.",
      category: "Notion",
      stepFunction: "readPageStep",
      stepImportPath: "read-page",
      outputFields: [
        { field: "title", description: "Titulo de la pagina" },
        { field: "text", description: "Contenido como texto plano" },
        { field: "url", description: "Link para abrirla" },
        { field: "truncated", description: "true si se corto por el limite de bloques" },
      ],
      configFields: [
        field("pageId", "ID o URL de la pagina", "1AbC...", true),
        field("maxBlocks", "Maximo de bloques", "300"),
      ],
    },
  ],
};

registerIntegration(notionPlugin);
export default notionPlugin;
