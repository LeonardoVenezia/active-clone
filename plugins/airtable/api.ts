// Airtable Web API: https://api.airtable.com/v0/{baseId}/{tabla}
// Auth: personal access token (pat...) con los scopes data.records:read y
// data.records:write, y la base agregada en el token.
export const AIRTABLE_API = "https://api.airtable.com/v0";

export const NOT_CONFIGURED_ERROR =
  "Airtable is not configured. Add the personal access token in Project Integrations.";

type CredentialsLike = { AIRTABLE_TOKEN?: string };

export function hasAirtableCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.AIRTABLE_TOKEN);
}

export async function airtableRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: { query?: Record<string, string | number | undefined>; body?: unknown } = {}
): Promise<unknown> {
  const url = new URL(`${AIRTABLE_API}${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${credentials.AIRTABLE_TOKEN ?? ""}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Airtable rechazo el token");
    }
    if (response.status === 403) {
      throw new Error(
        "El token de Airtable no tiene permiso sobre esa base. Revisa los scopes y que la base este agregada al token."
      );
    }
    if (response.status === 404) {
      throw new Error("No encontre la base o la tabla. Revisa los IDs.");
    }
    let message = "";
    try {
      const data = (await response.json()) as { error?: { message?: string } | string };
      message =
        (typeof data.error === "object" ? data.error?.message : data.error) ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

/** Acepta el ID de la base o la URL completa del navegador. */
export function parseBaseId(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const fromUrl = value.match(/(app[A-Za-z0-9]{14,})/u);
  const candidate = fromUrl ? fromUrl[1] : value;
  return /^app[A-Za-z0-9]{14,}$/u.test(candidate) ? candidate : null;
}

/** La tabla puede venir por nombre o por ID (tbl...). */
export function parseTableName(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const fromUrl = value.match(/(tbl[A-Za-z0-9]{14,})/u);
  return (fromUrl ? fromUrl[1] : value).slice(0, 200);
}

/** Parseo defensivo del JSON de campos que escribe el usuario. */
export function parseFields(raw: string | undefined): Record<string, unknown> | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export type AirtableRecord = {
  id: string;
  createdTime: string;
  fields: Record<string, unknown>;
};

export function parseRecord(raw: unknown): AirtableRecord {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fields =
    obj.fields && typeof obj.fields === "object" && !Array.isArray(obj.fields)
      ? (obj.fields as Record<string, unknown>)
      : {};
  return {
    id: typeof obj.id === "string" ? obj.id : "",
    createdTime: typeof obj.createdTime === "string" ? obj.createdTime : "",
    fields,
  };
}

export function parseRecords(raw: unknown): AirtableRecord[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const records = Array.isArray(obj.records) ? obj.records : [];
  return records.map(parseRecord);
}
