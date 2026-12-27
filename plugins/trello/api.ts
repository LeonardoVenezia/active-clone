// Trello REST API: https://api.trello.com/1
// Auth: API key + token del usuario, que se generan en
// trello.com/power-ups/admin (una app propia) o con el enlace de autorizacion.
export const TRELLO_API = "https://api.trello.com/1";

export const NOT_CONFIGURED_ERROR =
  "Trello is not configured. Add the API key and the token.";

type CredentialsLike = {
  TRELLO_API_KEY?: string;
  TRELLO_TOKEN?: string;
};

export function hasTrelloCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.TRELLO_API_KEY && credentials.TRELLO_TOKEN);
}

/** Un ID de Trello son 24 caracteres hex. Acepta tambien la URL del tablero. */
export function parseTrelloId(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const match = value.match(/[0-9a-fA-F]{24}/u);
  if (match) {
    return match[0].toLowerCase();
  }
  return /^[0-9a-zA-Z]{8,64}$/u.test(value) ? value : null;
}

export async function trelloRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT",
  path: string,
  options: { query?: Record<string, string | undefined>; body?: Record<string, string> } = {}
): Promise<unknown> {
  const url = new URL(`${TRELLO_API}${path}`);
  url.searchParams.set("key", credentials.TRELLO_API_KEY ?? "");
  url.searchParams.set("token", credentials.TRELLO_TOKEN ?? "");
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, value);
    }
  }
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Trello rechazo la API key o el token");
    }
    if (response.status === 404) {
      throw new Error("No encontre el tablero, la lista o la tarjeta");
    }
    let message = "";
    try {
      const text = await response.text();
      message = text.slice(0, 200);
    } catch {
      // Sin cuerpo.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

export type TrelloCard = {
  id: string;
  name: string;
  desc: string;
  due: string;
  listId: string;
  url: string;
  closed: boolean;
};

export function parseCard(raw: unknown): TrelloCard {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    id: typeof obj.id === "string" ? obj.id : "",
    name: typeof obj.name === "string" ? obj.name : "",
    desc: typeof obj.desc === "string" ? obj.desc : "",
    due: typeof obj.due === "string" ? obj.due : "",
    listId: typeof obj.idList === "string" ? obj.idList : "",
    url: typeof obj.url === "string" ? obj.url : "",
    closed: obj.closed === true,
  };
}

export function parseCards(raw: unknown): TrelloCard[] {
  return Array.isArray(raw) ? raw.map(parseCard) : [];
}
