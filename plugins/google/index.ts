import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { docsActions } from "./docs-actions";
import { driveActions } from "./drive-actions";
import { GoogleIcon } from "./icon";

const spreadsheetIdField = {
  key: "spreadsheetId",
  label: "ID de la planilla",
  type: "template-input" as const,
  placeholder: "1AbC... o {{Crear planilla.spreadsheetId}}",
  hint: "Sale de la URL: docs.google.com/spreadsheets/d/<ID>/edit",
  required: true,
};

const googlePlugin: IntegrationPlugin = {
  type: "google",
  label: "Google",
  description:
    "Sheets, Calendar, Drive y Docs de tu cuenta de Google, con una sola conexión",

  icon: GoogleIcon,

  formFields: [
    {
      id: "accountEmail",
      label: "Cuenta",
      type: "text",
      placeholder: "vos@gmail.com",
      configKey: "accountEmail",
      envVar: "GOOGLE_ACCOUNT_EMAIL",
      helpText: "Se completa solo al conectar tu cuenta con Google.",
    },
    {
      id: "accessToken",
      label: "Access Token",
      type: "password",
      placeholder: "ya29...",
      configKey: "accessToken",
      envVar: "GOOGLE_ACCESS_TOKEN",
      helpText: "Se renueva solo con el Refresh Token.",
    },
    {
      id: "refreshToken",
      label: "Refresh Token",
      type: "password",
      placeholder: "1//...",
      configKey: "refreshToken",
      envVar: "GOOGLE_REFRESH_TOKEN",
      helpText: "Permite renovar el Access Token sin volver a autorizar.",
    },
  ],

  triggers: [
    {
      slug: "event-changed",
      label: "Evento de Calendar cambió",
      description:
        "Se dispara cuando se crea, mueve o cancela un evento en el calendario principal. Trae el ID, el título y las fechas.",
      category: "Google Calendar",
      configFields: [],
      outputFields: [
        { field: "eventId", description: "ID del evento" },
        { field: "summary", description: "Título" },
        { field: "start", description: "Inicio" },
        { field: "end", description: "Fin" },
        { field: "status", description: "confirmed o cancelled" },
      ],
    },
  ],

  webhook: {},

  testConfig: {
    getTestFunction: async () => {
      const { testGoogle } = await import("./test");
      return testGoogle;
    },
  },

  actions: [
    {
      slug: "create-spreadsheet",
      label: "Crear planilla",
      description: "Crea una planilla de Sheets nueva y devuelve su ID y su link.",
      category: "Google Sheets",
      stepFunction: "createSpreadsheetStep",
      stepImportPath: "create-spreadsheet",
      outputFields: [
        { field: "spreadsheetId", description: "ID de la planilla" },
        { field: "spreadsheetUrl", description: "Link para abrirla" },
      ],
      configFields: [
        { key: "title", label: "Nombre", type: "template-input", required: true },
        {
          key: "sheetName",
          label: "Nombre de la primera hoja",
          type: "template-input",
          placeholder: "Hoja 1",
        },
      ],
    },
    {
      slug: "list-sheets",
      label: "Listar hojas",
      description:
        "Devuelve las hojas de una planilla con su nombre, ID y tamaño. Sirve para no adivinar el nombre de la pestaña.",
      category: "Google Sheets",
      stepFunction: "listSheetsStep",
      stepImportPath: "list-sheets",
      outputFields: [
        {
          field: "sheets",
          description: "Hojas (sheetId, title, rowCount, columnCount)",
        },
        { field: "count", description: "Cuántas hojas tiene" },
      ],
      configFields: [spreadsheetIdField],
    },
    {
      slug: "read-range",
      label: "Leer rango",
      description:
        "Lee un rango y devuelve las filas como lista de listas. Rango tipo 'Hoja 1!A1:D20'.",
      category: "Google Sheets",
      stepFunction: "readRangeStep",
      stepImportPath: "read-range",
      outputFields: [
        { field: "values", description: "Filas de celdas" },
        { field: "rows", description: "Cantidad de filas leídas" },
      ],
      configFields: [
        spreadsheetIdField,
        {
          key: "range",
          label: "Rango",
          type: "template-input",
          placeholder: "Hoja 1!A1:D20",
          required: true,
        },
      ],
    },
    {
      slug: "write-range",
      label: "Escribir rango",
      description:
        "Escribe filas en un rango exacto, pisando lo que haya. Los valores van en JSON.",
      category: "Google Sheets",
      stepFunction: "writeRangeStep",
      stepImportPath: "write-range",
      outputFields: [
        { field: "updatedRange", description: "Rango que se escribió" },
        { field: "updatedRows", description: "Filas escritas" },
      ],
      configFields: [
        spreadsheetIdField,
        {
          key: "range",
          label: "Rango",
          type: "template-input",
          placeholder: "Hoja 1!A2",
          required: true,
        },
        {
          key: "values",
          label: "Valores (JSON)",
          type: "template-textarea",
          rows: 4,
          placeholder: '[["Ana", 30]]',
          required: true,
        },
      ],
    },
    {
      slug: "append-row",
      label: "Agregar fila",
      description:
        "Agrega una o más filas al final de una tabla, sin pisar lo que ya está.",
      category: "Google Sheets",
      stepFunction: "appendRowStep",
      stepImportPath: "append-row",
      outputFields: [
        { field: "updatedRange", description: "Rango donde quedó" },
        { field: "updatedRows", description: "Filas agregadas" },
      ],
      configFields: [
        spreadsheetIdField,
        {
          key: "range",
          label: "Hoja o rango",
          type: "template-input",
          placeholder: "Hoja 1!A1",
          required: true,
        },
        {
          key: "values",
          label: "Valores (JSON)",
          type: "template-textarea",
          rows: 4,
          placeholder: '[["Ana", "ana@empresa.com", 30]]',
          required: true,
        },
      ],
    },
    {
      slug: "list-events",
      label: "Listar eventos",
      description:
        "Lista eventos entre dos fechas, opcionalmente filtrando por texto. Fechas en ISO.",
      category: "Google Calendar",
      stepFunction: "listEventsStep",
      stepImportPath: "list-events",
      outputFields: [
        {
          field: "events",
          description: "Eventos (id, summary, start, end, location, attendees, link)",
        },
        { field: "count", description: "Cuántos eventos volvieron" },
      ],
      configFields: [
        {
          key: "calendarId",
          label: "Calendario",
          type: "template-input",
          placeholder: "primary",
          hint: "primary es el calendario principal. También acepta el email del calendario.",
        },
        {
          key: "timeMin",
          label: "Desde",
          type: "template-input",
          placeholder: "2026-12-28T00:00:00-03:00",
        },
        {
          key: "timeMax",
          label: "Hasta",
          type: "template-input",
          placeholder: "2027-01-04T00:00:00-03:00",
        },
        { key: "query", label: "Buscar", type: "template-input", placeholder: "reunión" },
        {
          key: "limit",
          label: "Cantidad máxima",
          type: "template-input",
          placeholder: "10",
          example: "10",
        },
      ],
    },
    {
      slug: "create-event",
      label: "Crear evento",
      description:
        "Crea un evento con título, inicio y fin. Con una fecha suelta lo crea de todo el día.",
      category: "Google Calendar",
      stepFunction: "createEventStep",
      stepImportPath: "create-event",
      outputFields: [
        { field: "id", description: "ID del evento" },
        { field: "link", description: "Link para abrirlo" },
        { field: "start", description: "Inicio confirmado" },
      ],
      configFields: [
        {
          key: "calendarId",
          label: "Calendario",
          type: "template-input",
          placeholder: "primary",
        },
        { key: "summary", label: "Título", type: "template-input", required: true },
        {
          key: "start",
          label: "Inicio",
          type: "template-input",
          placeholder: "2026-12-28T09:00:00",
          required: true,
        },
        {
          key: "end",
          label: "Fin",
          type: "template-input",
          placeholder: "2026-12-28T10:00:00",
          required: true,
        },
        {
          key: "timeZone",
          label: "Zona horaria",
          type: "template-input",
          placeholder: "America/Argentina/Buenos_Aires",
          example: "America/Argentina/Buenos_Aires",
        },
        { key: "description", label: "Descripción", type: "template-textarea", rows: 4 },
        { key: "location", label: "Lugar", type: "template-input" },
        {
          key: "attendees",
          label: "Invitados",
          type: "template-input",
          placeholder: "ana@empresa.com, luis@empresa.com",
          hint: "Emails separados por coma. Google les manda la invitación.",
        },
      ],
    },
    ...docsActions,
    ...driveActions,
  ],
};

registerIntegration(googlePlugin);
export default googlePlugin;
