import type { IntegrationPlugin } from "../registry";
import { registerIntegration } from "../registry";
import { MicrosoftIcon } from "./icon";

const microsoftPlugin: IntegrationPlugin = {
  type: "microsoft",
  label: "Microsoft 365",
  description:
    "Outlook, Calendar, OneDrive y Excel de tu cuenta de Microsoft, con una sola conexión",

  icon: MicrosoftIcon,

  formFields: [
    {
      id: "accountEmail",
      label: "Cuenta",
      type: "text",
      placeholder: "vos@outlook.com",
      configKey: "accountEmail",
      envVar: "MICROSOFT_ACCOUNT_EMAIL",
      helpText: "Se completa solo al conectar tu cuenta con Microsoft.",
    },
    {
      id: "accessToken",
      label: "Access Token",
      type: "password",
      placeholder: "EwB...",
      configKey: "accessToken",
      envVar: "MICROSOFT_ACCESS_TOKEN",
      helpText: "Se renueva solo con el Refresh Token.",
    },
    {
      id: "refreshToken",
      label: "Refresh Token",
      type: "password",
      placeholder: "M.C5...",
      configKey: "refreshToken",
      envVar: "MICROSOFT_REFRESH_TOKEN",
      helpText: "Permite renovar el Access Token sin volver a autorizar.",
    },
  ],

  triggers: [
    {
      slug: "message-received",
      label: "Mail nuevo",
      description:
        "Se dispara cuando llega un mail a la bandeja de Outlook. Trae el ID del mensaje, remitente, asunto y resumen.",
      category: "Outlook",
      configFields: [],
      outputFields: [
        { field: "messageId", description: "ID del mensaje (sirve para Leer un mail)" },
        { field: "from", description: "Remitente" },
        { field: "subject", description: "Asunto" },
        { field: "receivedAt", description: "Fecha de recepcion" },
        { field: "preview", description: "Resumen del cuerpo" },
      ],
    },
  ],

  webhook: {},

  testConfig: {
    getTestFunction: async () => {
      const { testMicrosoft } = await import("./test");
      return testMicrosoft;
    },
  },

  actions: [
    {
      slug: "list-messages",
      label: "Listar mails (Outlook)",
      description:
        "Lista los mails de la bandeja de Outlook, con búsqueda opcional. Devuelve id, remitente, asunto, fecha y un resumen.",
      category: "Outlook",
      stepFunction: "listMessagesStep",
      stepImportPath: "list-messages",
      outputFields: [
        { field: "messages", description: "Mails (id, from, subject, receivedAt, preview, isRead)" },
        { field: "count", description: "Cuántos mails volvieron" },
      ],
      configFields: [
        {
          key: "query",
          label: "Búsqueda",
          type: "template-input",
          placeholder: "factura",
          hint: "Texto libre. Outlook busca en asunto y cuerpo.",
        },
        {
          key: "folder",
          label: "Carpeta",
          type: "template-input",
          placeholder: "inbox",
          example: "inbox",
        },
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
      slug: "get-message",
      label: "Leer un mail (Outlook)",
      description:
        "Lee un mail completo por su ID: remitente, destinatarios, asunto, cuerpo y link para abrirlo en Outlook.",
      category: "Outlook",
      stepFunction: "getMessageStep",
      stepImportPath: "get-message",
      outputFields: [
        { field: "id", description: "ID del mensaje" },
        { field: "from", description: "Remitente" },
        { field: "to", description: "Destinatarios" },
        { field: "subject", description: "Asunto" },
        { field: "receivedAt", description: "Fecha de recepción" },
        { field: "body", description: "Cuerpo del mail" },
        { field: "isHtml", description: "Si el cuerpo es HTML" },
        { field: "hasAttachments", description: "Si trae adjuntos" },
        { field: "webLink", description: "Link al mail en Outlook" },
      ],
      configFields: [
        {
          key: "messageId",
          label: "ID del mensaje",
          type: "template-input",
          placeholder: "{{Listar mails.messages[0].id}}",
          required: true,
        },
      ],
    },
    {
      slug: "send-message",
      label: "Enviar mail (Outlook)",
      description: "Manda un mail desde la cuenta de Outlook conectada.",
      category: "Outlook",
      stepFunction: "sendMessageStep",
      stepImportPath: "send-message",
      outputFields: [{ field: "sent", description: "true si salió" }],
      configFields: [
        {
          key: "to",
          label: "Para",
          type: "template-input",
          placeholder: "cliente@empresa.com",
          required: true,
        },
        { key: "subject", label: "Asunto", type: "template-input", required: true },
        { key: "body", label: "Mensaje", type: "template-textarea", rows: 8, required: true },
        { key: "cc", label: "CC", type: "template-input" },
        { key: "bcc", label: "CCO", type: "template-input" },
        {
          key: "isHtml",
          label: "Es HTML",
          type: "select",
          options: [
            { value: "false", label: "No, texto simple" },
            { value: "true", label: "Sí, HTML" },
          ],
          defaultValue: "false",
        },
      ],
    },
    {
      slug: "list-events",
      label: "Listar eventos (Microsoft Calendar)",
      description:
        "Lista los eventos del calendario entre dos fechas. Fechas en ISO: 2026-12-28T09:00:00.",
      category: "Microsoft Calendar",
      stepFunction: "listEventsStep",
      stepImportPath: "list-events",
      outputFields: [
        { field: "events", description: "Eventos (id, subject, start, end, location, attendees, link)" },
        { field: "count", description: "Cuántos eventos volvieron" },
      ],
      configFields: [
        {
          key: "start",
          label: "Desde",
          type: "template-input",
          placeholder: "2026-12-28T00:00:00",
          required: true,
        },
        {
          key: "end",
          label: "Hasta",
          type: "template-input",
          placeholder: "2027-01-04T00:00:00",
          required: true,
        },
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
      label: "Crear evento (Microsoft Calendar)",
      description:
        "Crea un evento con título, inicio y fin, y opcionalmente invitados.",
      category: "Microsoft Calendar",
      stepFunction: "createEventStep",
      stepImportPath: "create-event",
      outputFields: [
        { field: "id", description: "ID del evento" },
        { field: "link", description: "Link para abrirlo" },
        { field: "start", description: "Inicio confirmado" },
      ],
      configFields: [
        { key: "subject", label: "Título", type: "template-input", required: true },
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
          hint: "Emails separados por coma.",
        },
      ],
    },
    {
      slug: "list-files",
      label: "Listar archivos (OneDrive)",
      description:
        "Lista los archivos de la raíz de OneDrive, con búsqueda por nombre.",
      category: "OneDrive",
      stepFunction: "listFilesStep",
      stepImportPath: "list-files",
      outputFields: [
        { field: "files", description: "Archivos (id, name, size, modifiedAt, isFolder, webUrl)" },
        { field: "count", description: "Cuántos archivos volvieron" },
      ],
      configFields: [
        { key: "query", label: "Buscar por nombre", type: "template-input" },
        {
          key: "limit",
          label: "Cantidad máxima",
          type: "template-input",
          placeholder: "20",
          example: "20",
        },
      ],
    },
    {
      slug: "upload-file",
      label: "Subir archivo (OneDrive)",
      description:
        "Sube un archivo a OneDrive desde base64 y devuelve su ID y su link.",
      category: "OneDrive",
      stepFunction: "uploadFileStep",
      stepImportPath: "upload-file",
      outputFields: [
        { field: "id", description: "ID del archivo" },
        { field: "name", description: "Nombre con el que quedó" },
        { field: "webUrl", description: "Link para abrirlo" },
      ],
      configFields: [
        {
          key: "path",
          label: "Ruta",
          type: "template-input",
          placeholder: "/Facturas/factura.pdf",
          required: true,
        },
        {
          key: "contentBase64",
          label: "Contenido (base64)",
          type: "template-textarea",
          rows: 4,
          required: true,
        },
        {
          key: "mimeType",
          label: "Tipo de archivo",
          type: "template-input",
          placeholder: "application/pdf",
        },
      ],
    },
    {
      slug: "read-workbook-range",
      label: "Leer rango de Excel",
      description:
        "Lee un rango de un libro de Excel en OneDrive y devuelve las filas.",
      category: "Excel",
      stepFunction: "readRangeStep",
      stepImportPath: "read-workbook-range",
      outputFields: [
        { field: "values", description: "Filas de celdas" },
        { field: "rows", description: "Cantidad de filas leídas" },
      ],
      configFields: [
        {
          key: "itemId",
          label: "ID del libro",
          type: "template-input",
          placeholder: "{{Listar archivos.files[0].id}}",
          required: true,
        },
        {
          key: "sheet",
          label: "Hoja",
          type: "template-input",
          placeholder: "Hoja1",
          required: true,
        },
        {
          key: "range",
          label: "Rango",
          type: "template-input",
          placeholder: "A1:D20",
          required: true,
        },
      ],
    },
    {
      slug: "write-workbook-range",
      label: "Escribir rango de Excel",
      description:
        "Escribe filas en un rango de un libro de Excel en OneDrive. Los valores van en JSON.",
      category: "Excel",
      stepFunction: "writeRangeStep",
      stepImportPath: "write-workbook-range",
      outputFields: [
        { field: "updatedRows", description: "Filas escritas" },
        { field: "updatedRange", description: "Rango que se escribió" },
      ],
      configFields: [
        {
          key: "itemId",
          label: "ID del libro",
          type: "template-input",
          placeholder: "{{Listar archivos.files[0].id}}",
          required: true,
        },
        {
          key: "sheet",
          label: "Hoja",
          type: "template-input",
          placeholder: "Hoja1",
          required: true,
        },
        {
          key: "range",
          label: "Rango",
          type: "template-input",
          placeholder: "A2",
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
  ],
};

registerIntegration(microsoftPlugin);
export default microsoftPlugin;
