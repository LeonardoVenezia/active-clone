// Supabase REST (PostgREST): {proyecto}/rest/v1/{tabla}
// Auth: apikey + Bearer con la service_role key. La service key saltea RLS, asi
// que conviene usarla solo del lado servidor, que es donde corren los pasos.
export const NOT_CONFIGURED_ERROR =
  "Supabase is not configured. Add the project URL and the service role key.";

type CredentialsLike = {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_KEY?: string;
};

export function hasSupabaseCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.SUPABASE_URL && credentials.SUPABASE_SERVICE_KEY);
}

/** Acepta la URL del proyecto o sólo la referencia (abcdwxyz). */
export function projectUrl(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  if (/^https?:\/\//iu.test(value)) {
    try {
      const url = new URL(value);
      return `${url.protocol}//${url.host}`;
    } catch {
      return null;
    }
  }
  return /^[a-z0-9]{15,}$/u.test(value) ? `https://${value}.supabase.co` : null;
}

/** Tabla: nombre simple, sin barras ni espacios. */
export function parseTable(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  return /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/u.test(value) ? value : null;
}

/**
 * Filtros como objeto JSON: {"estado":"pendiente","tienda_id":7} se vuelve
 * estado=eq.pendiente&tienda_id=eq.7, que es la sintaxis de PostgREST.
 */
export function buildFilters(raw: string | undefined): URLSearchParams | null {
  const value = (raw ?? "").trim();
  const params = new URLSearchParams();
  if (!value) {
    return params;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    for (const [key, filterValue] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/u.test(key)) {
        return null;
      }
      if (filterValue === null || filterValue === undefined) {
        params.set(key, "is.null");
      } else {
        params.set(key, `eq.${String(filterValue)}`);
      }
    }
    return params;
  } catch {
    return null;
  }
}

export function parseJsonBody(raw: string | undefined): Record<string, unknown> | null {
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

export function parseRows(raw: unknown): Record<string, unknown>[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map((row) =>
    row && typeof row === "object" ? (row as Record<string, unknown>) : {}
  );
}

export async function supabaseRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PATCH",
  table: string,
  options: {
    query?: URLSearchParams;
    body?: unknown;
    prefer?: string;
  } = {}
): Promise<unknown> {
  const base = projectUrl(credentials.SUPABASE_URL);
  if (!base) {
    throw new Error("La URL del proyecto de Supabase no es valida");
  }
  const url = new URL(`${base}/rest/v1/${table}`);
  for (const [key, value] of options.query ?? []) {
    url.searchParams.set(key, value);
  }
  const key = credentials.SUPABASE_SERVICE_KEY ?? "";
  const response = await fetch(url, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Supabase rechazo la service key");
    }
    if (response.status === 404) {
      throw new Error("No encontre la tabla. Revisa el nombre y el schema.");
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; hint?: string };
      message = data.message ?? data.hint ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : [];
}
