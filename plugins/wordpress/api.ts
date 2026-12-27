// WordPress REST API: {sitio}/wp-json/wp/v2
// Auth: Application Password (Usuarios, perfil, Contrasenas de aplicacion) por
// Basic auth. No hace falta plugin ni OAuth: es una clave que se genera en el
// propio WordPress y se puede revocar.
export const NOT_CONFIGURED_ERROR =
  "WordPress is not configured. Add the site URL, the user and the application password.";

type CredentialsLike = {
  WORDPRESS_SITE_URL?: string;
  WORDPRESS_USERNAME?: string;
  WORDPRESS_APP_PASSWORD?: string;
};

export function hasWordpressCredentials(credentials: CredentialsLike): boolean {
  return Boolean(
    credentials.WORDPRESS_SITE_URL &&
      credentials.WORDPRESS_USERNAME &&
      credentials.WORDPRESS_APP_PASSWORD
  );
}

/**
 * Acepta "mitienda.com", "mitienda.com/wp" o la URL completa, y devuelve la
 * base sin barra final. Si no trae esquema asume https.
 */
export function normalizeSiteUrl(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const withScheme = /^https?:\/\//iu.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes(".") || url.hostname.endsWith(".")) {
      return null;
    }
    const path = url.pathname.replace(/\/+$/u, "");
    return `${url.protocol}//${url.host}${path}`;
  } catch {
    return null;
  }
}

/**
 * base64 sin Buffer ni node:crypto: el sandbox de workflows no los tiene.
 * TextEncoder pasa el texto a bytes y btoa arma el base64.
 */
export function base64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export function authHeader(username: string, appPassword: string): string {
  // WordPress muestra la contrasena con espacios; se ignoran.
  const password = (appPassword ?? "").replace(/\s+/gu, "");
  return `Basic ${base64(`${username}:${password}`)}`;
}

export async function wordpressRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  options: { query?: Record<string, string | number | undefined>; body?: unknown } = {}
): Promise<unknown> {
  const siteUrl = normalizeSiteUrl(credentials.WORDPRESS_SITE_URL);
  if (!siteUrl) {
    throw new Error("La URL del sitio de WordPress no es valida");
  }
  const url = new URL(`${siteUrl}/wp-json/wp/v2${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url, {
    method,
    headers: {
      Authorization: authHeader(
        credentials.WORDPRESS_USERNAME ?? "",
        credentials.WORDPRESS_APP_PASSWORD ?? ""
      ),
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        "WordPress rechazo el usuario o la contrasena de aplicacion"
      );
    }
    if (response.status === 403) {
      throw new Error("El usuario de WordPress no tiene permiso para esto");
    }
    if (response.status === 404) {
      throw new Error(
        "No encontre la ruta. Revisa la URL del sitio y que la API REST este habilitada."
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

export type WpPost = {
  id: number;
  title: string;
  link: string;
  status: string;
  date: string;
};

/** Normaliza un post de la API a lo que devuelve el paso. */
export function parsePost(raw: unknown): WpPost {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const title = obj.title;
  const rendered =
    title && typeof title === "object"
      ? (title as Record<string, unknown>).rendered
      : undefined;
  return {
    id: typeof obj.id === "number" ? obj.id : 0,
    title: typeof rendered === "string" ? stripHtml(rendered) : "",
    link: typeof obj.link === "string" ? obj.link : "",
    status: typeof obj.status === "string" ? obj.status : "",
    date: typeof obj.date === "string" ? obj.date : "",
  };
}

/** WordPress devuelve el titulo con entidades y tags: aca queda texto limpio. */
export function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/gu, "")
    .replace(/&nbsp;/gu, " ")
    .replace(/&amp;/gu, "&")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#0?39;/gu, "'")
    .trim();
}
