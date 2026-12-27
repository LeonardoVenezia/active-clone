// Notion API: https://developers.notion.com/reference
// Auth: token de una integracion interna, en el header Authorization.
// La integracion ademas tiene que estar compartida con la pagina o base.
export const NOTION_API = "https://api.notion.com/v1";
export const NOTION_VERSION = "2022-06-28";

export const NOT_CONFIGURED_ERROR =
  "Notion token is not configured. Please add it in Project Integrations.";

type CredentialsLike = { NOTION_TOKEN?: string };

export function hasNotionCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.NOTION_TOKEN);
}

export async function notionRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<unknown> {
  const response = await fetch(`${NOTION_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${credentials.NOTION_TOKEN ?? ""}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("El token de Notion no es valido o la integracion fue revocada");
    }
    if (response.status === 404) {
      throw new Error(
        "No encontre esa pagina o base en Notion. Revisa el ID y que la integracion tenga acceso."
      );
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; code?: string };
      message = data.message ?? data.code ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

/** Parte una lista de bloques en tandas de 100 (maximo de la API). */
export function chunkBlocks<T>(blocks: T[], size = 100): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < blocks.length; index += size) {
    chunks.push(blocks.slice(index, index + size));
  }
  return chunks;
}
