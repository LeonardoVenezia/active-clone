// Helpers puros de Notion: aplanan rich text y bloques a texto plano, y arman
// el payload de una pagina. Sin server-only, para poder testearlos en node.

type Json = Record<string, unknown>;

export function asObject(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : null;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Concatena los tramos de texto de una propiedad rich_text/title. */
export function richTextToPlainText(value: unknown): string {
  return asArray(value)
    .map((item) => {
      const text = asObject(asObject(item)?.text)?.content;
      if (typeof text === "string") {
        return text;
      }
      const plain = asObject(item)?.plain_text;
      return typeof plain === "string" ? plain : "";
    })
    .join("");
}

const BLOCK_TEXT_KEYS = [
  "paragraph",
  "heading_1",
  "heading_2",
  "heading_3",
  "bulleted_list_item",
  "numbered_list_item",
  "to_do",
  "toggle",
  "quote",
  "callout",
  "code",
];

/** Texto de un bloque suelto, sin mirar sus hijos. */
export function blockToPlainText(block: unknown): string {
  const obj = asObject(block);
  if (!obj) {
    return "";
  }
  for (const key of BLOCK_TEXT_KEYS) {
    const container = asObject(obj[key]);
    if (container) {
      return richTextToPlainText(container.rich_text);
    }
  }
  const childPage = asObject(obj.child_page);
  if (childPage && typeof childPage.title === "string") {
    return childPage.title;
  }
  return "";
}

/** Convierte una lista de bloques (de children) en texto plano. */
export function blocksToPlainText(blocks: unknown): string {
  const lines: string[] = [];
  for (const block of asArray(blocks)) {
    const text = blockToPlainText(block);
    if (text) {
      lines.push(text);
    }
  }
  return lines.join("\n");
}

/** Parseo defensivo de un JSON de usuario: objeto u null. */
export function parseJsonObject(raw: string | undefined): Json | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return asObject(parsed);
  } catch {
    return null;
  }
}

/** Parseo defensivo de un JSON de usuario: array u null. */
export function parseJsonArray(raw: string | undefined): unknown[] | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function paragraphBlock(text: string) {
  return {
    object: "block",
    type: "paragraph",
    paragraph: { rich_text: [{ type: "text", text: { content: text } }] },
  };
}

export function titleProperty(text: string) {
  return { title: [{ type: "text", text: { content: text } }] };
}

/** Propiedades de una pagina hija de otra pagina: solo el titulo. */
export function pageProperties(title: string, extra: Json | null): Json {
  return { ...(extra ?? {}), ...(title ? { title: titleProperty(title) } : {}) };
}

/** Valor legible de una propiedad de pagina, sin importar el tipo. */
export function propertyToPlainValue(property: unknown): string {
  const obj = asObject(property);
  if (!obj) {
    return "";
  }
  const type = typeof obj.type === "string" ? obj.type : "";
  if (type === "title" || type === "rich_text") {
    return richTextToPlainText(obj[type]);
  }
  if (type === "number") {
    return typeof obj.number === "number" ? String(obj.number) : "";
  }
  if (type === "select" || type === "status") {
    const name = asObject(obj[type])?.name;
    return typeof name === "string" ? name : "";
  }
  if (type === "multi_select") {
    return asArray(obj.multi_select)
      .map((item) => {
        const name = asObject(item)?.name;
        return typeof name === "string" ? name : "";
      })
      .filter(Boolean)
      .join(", ");
  }
  if (type === "date") {
    const start = asObject(obj.date)?.start;
    return typeof start === "string" ? start : "";
  }
  if (type === "checkbox") {
    return obj.checkbox === true ? "si" : "no";
  }
  if (type === "url" || type === "email" || type === "phone_number") {
    const value = obj[type];
    return typeof value === "string" ? value : "";
  }
  if (type === "people") {
    return asArray(obj.people)
      .map((person) => {
        const name = asObject(person)?.name;
        return typeof name === "string" ? name : "";
      })
      .filter(Boolean)
      .join(", ");
  }
  if (type === "formula") {
    const formula = asObject(obj.formula);
    const inner = formula?.string ?? formula?.number;
    return typeof inner === "string" || typeof inner === "number"
      ? String(inner)
      : "";
  }
  return "";
}

export type NotionRow = {
  id: string;
  url: string;
  title: string;
  properties: Record<string, string>;
};

/** Fila aplanada de una pagina o de un resultado de base de datos. */
export function pageRowToPlain(page: unknown): NotionRow {
  const obj = asObject(page);
  const properties = asObject(obj?.properties) ?? {};
  const flat: Record<string, string> = {};
  let title = "";
  for (const [name, value] of Object.entries(properties)) {
    const plain = propertyToPlainValue(value);
    if (plain) {
      flat[name] = plain;
    }
    if (!title && asObject(value)?.type === "title") {
      title = plain;
    }
  }
  return {
    id: typeof obj?.id === "string" ? obj.id : "",
    url: typeof obj?.url === "string" ? obj.url : "",
    title,
    properties: flat,
  };
}

/**
 * Acepta el ID pelado, el UUID con guiones o la URL de Notion. Devuelve el UUID
 * normalizado, o null si no hay un ID con forma valida.
 */
export function parseNotionId(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const dashed = value.match(
    /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/u
  );
  // En la URL el ID viene sin guiones; los guiones del slug se ignoran para no
  // cortar el ID en pedazos.
  const compact = [...value.replace(/-/gu, " ").matchAll(/[0-9a-fA-F]{32}/gu)].at(-1);
  const id = (dashed?.[0] ?? compact?.[0] ?? "").replace(/-/gu, "").toLowerCase();
  if (id.length !== 32) {
    return null;
  }
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
}
/** Bloques a partir de un texto: una linea por parrafo. */
export function textToBlocks(text: string): unknown[] {
  return (text ?? "")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => paragraphBlock(line));
}
