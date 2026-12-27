import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { WordpressIcon } from "./icon";

const wordpressPlugin: IntegrationPlugin = {
  type: "wordpress",
  label: "WordPress",
  description:
    "Crea y edita posts del blog de tu sitio WordPress con una contrasena de aplicacion",

  icon: WordpressIcon,

  formFields: [
    {
      id: "siteUrl",
      label: "URL del sitio",
      type: "text",
      placeholder: "mitienda.com",
      configKey: "siteUrl",
      envVar: "WORDPRESS_SITE_URL",
      helpText: "El dominio donde esta instalado WordPress. Si esta en una subcarpeta, incluila.",
    },
    {
      id: "username",
      label: "Usuario",
      type: "text",
      placeholder: "admin",
      configKey: "username",
      envVar: "WORDPRESS_USERNAME",
      helpText: "El usuario de WordPress que va a firmar los posts.",
    },
    {
      id: "appPassword",
      label: "Contrasena de aplicacion",
      type: "password",
      placeholder: "abcd EFGH 1234 ijkl",
      configKey: "appPassword",
      envVar: "WORDPRESS_APP_PASSWORD",
      helpText:
        "Se genera en Usuarios, tu perfil, Contrasenas de aplicacion. No es la contrasena de login y se puede revocar.",
      helpLink: {
        text: "Documentacion de WordPress",
        url: "https://developer.wordpress.org/rest-api/using-the-rest-api/authentication/",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testWordpress } = await import("./test");
      return testWordpress;
    },
  },

  actions: [
    {
      slug: "create-post",
      label: "Crear post",
      description:
        "Crea un post en el blog. Por defecto queda en borrador; con estado publish sale publicado.",
      category: "WordPress",
      stepFunction: "createPostStep",
      stepImportPath: "create-post",
      outputFields: [
        { field: "id", description: "ID del post" },
        { field: "title", description: "Titulo" },
        { field: "link", description: "Link publico" },
        { field: "status", description: "draft o publish" },
      ],
      configFields: [
        {
          key: "title",
          label: "Titulo",
          type: "template-input",
          placeholder: "{{Tema.titulo}}",
          required: true,
        },
        {
          key: "content",
          label: "Contenido",
          type: "template-textarea",
          rows: 10,
          hint: "Acepta HTML.",
          required: true,
        },
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "draft", label: "Borrador" },
            { value: "publish", label: "Publicado" },
          ],
          defaultValue: "draft",
        },
        {
          key: "excerpt",
          label: "Resumen",
          type: "template-textarea",
          rows: 3,
        },
      ],
    },
    {
      slug: "update-post",
      label: "Editar post",
      description:
        "Cambia el titulo, el contenido o el estado de un post que ya existe.",
      category: "WordPress",
      stepFunction: "updatePostStep",
      stepImportPath: "update-post",
      outputFields: [
        { field: "id", description: "ID del post" },
        { field: "link", description: "Link publico" },
        { field: "status", description: "Estado nuevo" },
      ],
      configFields: [
        {
          key: "postId",
          label: "ID del post",
          type: "template-input",
          placeholder: "{{Crear post.id}}",
          required: true,
        },
        { key: "title", label: "Titulo", type: "template-input" },
        { key: "content", label: "Contenido", type: "template-textarea", rows: 8 },
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "", label: "Sin cambiar" },
            { value: "draft", label: "Borrador" },
            { value: "publish", label: "Publicado" },
            { value: "private", label: "Privado" },
          ],
          defaultValue: "",
        },
      ],
    },
    {
      slug: "list-posts",
      label: "Listar posts",
      description: "Lista los posts del sitio, con busqueda y filtro por estado.",
      category: "WordPress",
      stepFunction: "listPostsStep",
      stepImportPath: "list-posts",
      outputFields: [
        { field: "posts", description: "Posts (id, title, link, status, date)" },
        { field: "count", description: "Cuantos volvieron" },
      ],
      configFields: [
        {
          key: "search",
          label: "Buscar",
          type: "template-input",
          placeholder: "envios",
        },
        {
          key: "status",
          label: "Estado",
          type: "select",
          options: [
            { value: "any", label: "Todos" },
            { value: "publish", label: "Publicados" },
            { value: "draft", label: "Borradores" },
            { value: "private", label: "Privados" },
          ],
          defaultValue: "any",
        },
        {
          key: "perPage",
          label: "Cantidad (max 100)",
          type: "template-input",
          placeholder: "10",
          example: "10",
        },
      ],
    },
  ],
};

registerIntegration(wordpressPlugin);
export default wordpressPlugin;
