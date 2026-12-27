import type { PluginAction } from "../registry";

/**
 * Drive por archivo: con el scope drive.file la app ve lo que creo y lo que la
 * persona elige, no la unidad entera. Es lo que evita la auditoria.
 */
export const driveActions: PluginAction[] = [
  {
    slug: "upload-file",
    label: "Subir archivo a Drive",
    description:
      "Sube un archivo a Drive desde base64 (lo que devuelve un adjunto de mail, por ejemplo) y devuelve su ID y su link.",
    category: "Google Drive",
    stepFunction: "uploadFileStep",
    stepImportPath: "upload-file",
    outputFields: [
      { field: "id", description: "ID del archivo" },
      { field: "name", description: "Nombre con el que quedo" },
      { field: "webViewLink", description: "Link para abrirlo" },
    ],
    configFields: [
      { key: "name", label: "Nombre", type: "template-input", required: true },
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
      {
        key: "folderId",
        label: "Carpeta",
        type: "template-input",
        placeholder: "ID de la carpeta",
      },
    ],
  },
  {
    slug: "download-file",
    label: "Bajar archivo de Drive",
    description: "Baja el contenido de un archivo de Drive y lo devuelve en base64.",
    category: "Google Drive",
    stepFunction: "downloadFileStep",
    stepImportPath: "download-file",
    outputFields: [
      { field: "mimeType", description: "Tipo de archivo" },
      { field: "size", description: "Tamano en bytes" },
      { field: "contentBase64", description: "Contenido en base64" },
    ],
    configFields: [
      { key: "fileId", label: "ID del archivo", type: "template-input", required: true },
    ],
  },
  {
    slug: "list-files",
    label: "Listar archivos de Drive",
    description:
      "Lista los archivos que la app creo o que la persona eligio, con busqueda por nombre. No ve el resto de la unidad.",
    category: "Google Drive",
    stepFunction: "listFilesStep",
    stepImportPath: "list-files",
    outputFields: [
      {
        field: "files",
        description: "Archivos (id, name, mimeType, modifiedTime, webViewLink)",
      },
      { field: "count", description: "Cuantos archivos volvieron" },
    ],
    configFields: [
      { key: "query", label: "Buscar por nombre", type: "template-input" },
      {
        key: "limit",
        label: "Cantidad maxima",
        type: "template-input",
        placeholder: "20",
        example: "20",
      },
    ],
  },
];
