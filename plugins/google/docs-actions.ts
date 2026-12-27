import type { PluginAction } from "../registry";

/**
 * Google Docs por la API v1. Lee el documento como texto plano (lo que hacian
 * los flujos que pasaban por Composio) y permite crear, agregar al final y
 * reemplazar. Todo con el scope `documents`, que no es restringido: no pide
 * auditoria de Google.
 */
const documentIdField = {
  key: "documentId",
  label: "ID o URL del documento",
  type: "template-input" as const,
  placeholder: "1AbC... o https://docs.google.com/document/d/1AbC.../edit",
  hint: "Pega la URL completa o solo el ID.",
  required: true,
};

export const docsActions: PluginAction[] = [
  {
    slug: "get-document",
    label: "Leer documento",
    description:
      "Lee un documento de Google Docs y devuelve todo su texto plano, sin formato. Las tablas salen con celdas separadas por tabulaciones.",
    category: "Google Docs",
    stepFunction: "getDocumentStep",
    stepImportPath: "get-document",
    outputFields: [
      { field: "text", description: "Todo el documento como texto plano" },
      { field: "content", description: "Igual que text (nombre que usa Composio)" },
      { field: "title", description: "Titulo del documento" },
      { field: "characters", description: "Cuantos caracteres tiene" },
      { field: "link", description: "Link para abrirlo" },
    ],
    configFields: [documentIdField],
  },
  {
    slug: "create-document",
    label: "Crear documento",
    description:
      "Crea un documento nuevo con un titulo y, si se lo pasas, el texto inicial.",
    category: "Google Docs",
    stepFunction: "createDocumentStep",
    stepImportPath: "create-document",
    outputFields: [
      { field: "documentId", description: "ID del documento creado" },
      { field: "link", description: "Link para abrirlo" },
      { field: "textWritten", description: "true si ademas se escribio el texto" },
    ],
    configFields: [
      { key: "title", label: "Titulo", type: "template-input", required: true },
      {
        key: "text",
        label: "Texto inicial",
        type: "template-textarea",
        rows: 8,
        hint: "Opcional. Se escribe al principio del documento.",
      },
    ],
  },
  {
    slug: "append-text",
    label: "Agregar texto al final",
    description:
      "Agrega texto al final del documento, sin tocar lo que ya tiene. Ideal para bitacoras y resumenes que crecen.",
    category: "Google Docs",
    stepFunction: "appendTextStep",
    stepImportPath: "append-text",
    outputFields: [
      { field: "documentId", description: "ID del documento" },
      { field: "charactersAdded", description: "Cuantos caracteres se agregaron" },
    ],
    configFields: [
      documentIdField,
      {
        key: "text",
        label: "Texto",
        type: "template-textarea",
        rows: 6,
        placeholder: "{{Leer mails.text}}",
        required: true,
      },
    ],
  },
  {
    slug: "replace-text",
    label: "Reemplazar texto",
    description:
      "Busca un texto en todo el documento y lo reemplaza. Sirve para completar plantillas tipo {{cliente}}.",
    category: "Google Docs",
    stepFunction: "replaceTextStep",
    stepImportPath: "replace-text",
    outputFields: [
      { field: "documentId", description: "ID del documento" },
      { field: "replacements", description: "Cuantas veces se reemplazo" },
    ],
    configFields: [
      documentIdField,
      {
        key: "find",
        label: "Buscar",
        type: "template-input",
        placeholder: "{{cliente}}",
        required: true,
      },
      {
        key: "replace",
        label: "Reemplazar por",
        type: "template-input",
        placeholder: "{{Cliente.nombre}}",
      },
      {
        key: "matchCase",
        label: "Distinguir mayusculas",
        type: "select",
        options: [
          { value: "false", label: "No" },
          { value: "true", label: "Si" },
        ],
        defaultValue: "false",
      },
    ],
  },
];
