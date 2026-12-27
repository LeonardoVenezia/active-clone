// Helpers puros de Google Docs: arman texto plano y requests del batchUpdate.
// Sin server-only a proposito, para que los tests corran fuera de Next.
//
// Forma de la respuesta de la API: docs.googleapis.com/v1/documents/{id}
// body.content[] trae elementos estructurales (paragraph, table, sectionBreak,
// tableOfContents); cada paragraph trae elements[] con textRun.content, que ya
// incluye el salto de linea del parrafo.

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function paragraphText(element: unknown): string {
  const paragraph = asObject(asObject(element)?.paragraph);
  if (!paragraph) {
    return "";
  }
  let out = "";
  for (const item of asArray(paragraph.elements)) {
    const textRun = asObject(asObject(item)?.textRun);
    const content = textRun?.content;
    if (typeof content === "string") {
      out += content;
    }
  }
  return out;
}

function cellText(cell: unknown): string {
  const content = asArray(asObject(cell)?.content);
  return content
    .map(structuralText)
    .join("")
    .replace(/\n+$/u, "")
    .trim();
}

function tableText(table: unknown): string {
  const rows = asArray(asObject(table)?.tableRows);
  const lines: string[] = [];
  for (const row of rows) {
    const cells = asArray(asObject(row)?.tableCells);
    lines.push(cells.map(cellText).join("\t"));
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}

function structuralText(element: unknown): string {
  const obj = asObject(element);
  if (!obj) {
    return "";
  }
  if (obj.paragraph) {
    return paragraphText(obj);
  }
  if (obj.table) {
    return tableText(obj.table);
  }
  if (obj.tableOfContents) {
    return asArray(asObject(obj.tableOfContents)?.content)
      .map(structuralText)
      .join("");
  }
  return "";
}

/** Todo el documento como texto plano. Devuelve "" si el payload no sirve. */
export function documentToPlainText(document: unknown): string {
  const body = asObject(asObject(document)?.body);
  if (!body) {
    return "";
  }
  return asArray(body.content).map(structuralText).join("");
}

/** Indice donde termina el cuerpo: ahi se inserta texto al final. */
export function documentEndIndex(document: unknown): number | null {
  const body = asObject(asObject(document)?.body);
  if (!body) {
    return null;
  }
  const content = asArray(body.content);
  for (let index = content.length - 1; index >= 0; index -= 1) {
    const endIndex = asObject(content[index])?.endIndex;
    if (typeof endIndex === "number" && endIndex > 1) {
      return endIndex - 1;
    }
  }
  return null;
}

export function documentTitle(document: unknown): string {
  const title = asObject(document)?.title;
  return typeof title === "string" ? title : "";
}

/**
 * Acepta el ID pelado o la URL completa de Docs. Devuelve null si no hay un ID
 * con forma valida, para no pegarle a la API con basura.
 */
export function parseDocumentId(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const fromUrl = value.match(/\/document\/d\/([A-Za-z0-9_-]{10,})/u);
  const candidate = fromUrl ? fromUrl[1] : value;
  return /^[A-Za-z0-9_-]{10,}$/u.test(candidate) ? candidate : null;
}

export function buildInsertRequest(text: string, index: number) {
  return { requests: [{ insertText: { location: { index }, text } }] };
}

export function buildReplaceRequest(
  find: string,
  replace: string,
  matchCase: boolean
) {
  return {
    requests: [
      {
        replaceAllText: {
          containsText: { text: find, matchCase },
          replaceText: replace,
        },
      },
    ],
  };
}

export function documentUrl(documentId: string): string {
  return `https://docs.google.com/document/d/${documentId}/edit`;
}
