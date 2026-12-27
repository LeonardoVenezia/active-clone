import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { SupabaseIcon } from "./icon";

const tableField = {
  key: "table",
  label: "Tabla",
  type: "template-input" as const,
  placeholder: "pedidos",
  hint: "El nombre de la tabla en el schema public.",
  required: true,
};

const filtersField = {
  key: "filters",
  label: "Filtros (JSON)",
  type: "template-textarea" as const,
  rows: 3,
  placeholder: '{"estado": "pendiente"}',
  hint: "Cada clave se compara con igualdad (eq).",
};

const supabasePlugin: IntegrationPlugin = {
  type: "supabase",
  label: "Supabase",
  description:
    "Lee, inserta y actualiza filas de una base de Supabase, como nodo de datos de los flujos",

  icon: SupabaseIcon,

  formFields: [
    {
      id: "url",
      label: "URL del proyecto",
      type: "text",
      placeholder: "https://abcdwxyz.supabase.co",
      configKey: "url",
      envVar: "SUPABASE_URL",
      helpText: "Sale en Supabase, Project Settings, API, Project URL.",
    },
    {
      id: "serviceKey",
      label: "Service role key",
      type: "password",
      placeholder: "eyJ...",
      configKey: "serviceKey",
      envVar: "SUPABASE_SERVICE_KEY",
      helpText:
        "Sale en Project Settings, API, service_role. Saltea RLS: se usa solo del lado servidor.",
      helpLink: {
        text: "supabase.com/dashboard",
        url: "https://supabase.com/dashboard",
      },
    },
  ],

  testConfig: {
    getTestFunction: async () => {
      const { testSupabase } = await import("./test");
      return testSupabase;
    },
  },

  actions: [
    {
      slug: "select-rows",
      label: "Leer filas",
      description:
        "Lee filas de una tabla con filtros por igualdad y limite. Devuelve las filas como objetos.",
      category: "Supabase",
      stepFunction: "selectRowsStep",
      stepImportPath: "select-rows",
      outputFields: [
        { field: "rows", description: "Filas" },
        { field: "count", description: "Cuantas volvieron" },
      ],
      configFields: [
        tableField,
        {
          key: "select",
          label: "Columnas",
          type: "template-input",
          placeholder: "id, estado, total",
          hint: "Vacio trae todas.",
        },
        filtersField,
        { key: "limit", label: "Cantidad (max 1000)", type: "template-input", placeholder: "25" },
      ],
    },
    {
      slug: "insert-row",
      label: "Insertar fila",
      description: "Inserta una fila con los valores que pases en JSON.",
      category: "Supabase",
      stepFunction: "insertRowStep",
      stepImportPath: "insert-row",
      outputFields: [
        { field: "inserted", description: "Cuantas filas se insertaron" },
        { field: "rows", description: "La fila insertada" },
      ],
      configFields: [
        tableField,
        {
          key: "values",
          label: "Valores (JSON)",
          type: "template-textarea",
          rows: 5,
          placeholder: '{"pedido": "1234", "total": 19900}',
          required: true,
        },
      ],
    },
    {
      slug: "update-rows",
      label: "Actualizar filas",
      description:
        "Actualiza las filas que matcheen los filtros. Sin filtros no corre: evita tocar la tabla entera.",
      category: "Supabase",
      stepFunction: "updateRowsStep",
      stepImportPath: "update-rows",
      outputFields: [
        { field: "updated", description: "Cuantas filas se actualizaron" },
        { field: "rows", description: "Las filas que quedaron" },
      ],
      configFields: [
        tableField,
        {
          key: "values",
          label: "Valores (JSON)",
          type: "template-textarea",
          rows: 4,
          placeholder: '{"estado": "enviado"}',
          required: true,
        },
        { ...filtersField, required: true },
      ],
    },
  ],
};

registerIntegration(supabasePlugin);
export default supabasePlugin;
