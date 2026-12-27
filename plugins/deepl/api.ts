// DeepL API: https://developers.deepl.com
// Auth: header Authorization: DeepL-Auth-Key <key>. Las claves que terminan en
// :fx son de la API free, que vive en otro host.
export const DEEPL_FREE_API = "https://api-free.deepl.com/v2";
export const DEEPL_PRO_API = "https://api.deepl.com/v2";

export const NOT_CONFIGURED_ERROR =
  "DeepL is not configured. Add the auth key in Project Integrations.";

type CredentialsLike = { DEEPL_AUTH_KEY?: string };

export function hasDeeplCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.DEEPL_AUTH_KEY);
}

/** Las claves free terminan en :fx y usan el host de la API free. */
export function apiBase(key: string | undefined): string {
  return (key ?? "").trim().endsWith(":fx") ? DEEPL_FREE_API : DEEPL_PRO_API;
}

/** DeepL espera el codigo en mayusculas (ES, EN, PT-BR). */
export function normalizeLang(raw: string | undefined): string | null {
  const value = (raw ?? "").trim().toUpperCase();
  return /^[A-Z]{2}(-[A-Z]{2})?$/u.test(value) ? value : null;
}

export async function deeplRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST",
  path: string,
  body?: unknown
): Promise<unknown> {
  const key = (credentials.DEEPL_AUTH_KEY ?? "").trim();
  const response = await fetch(`${apiBase(key)}${path}`, {
    method,
    headers: {
      Authorization: `DeepL-Auth-Key ${key}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 403) {
      throw new Error("DeepL rechazo la clave. Revisa que sea la del plan correcto (free o pro).");
    }
    if (response.status === 456) {
      throw new Error("La cuenta de DeepL se quedo sin caracteres este mes");
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string };
      message = data.message ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

export type DeeplTranslation = { detectedSource: string; text: string };

export function parseTranslations(raw: unknown): DeeplTranslation[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(obj.translations) ? obj.translations : [];
  return list.map((item) => {
    const entry = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    return {
      detectedSource:
        typeof entry.detected_source_language === "string"
          ? entry.detected_source_language
          : "",
      text: typeof entry.text === "string" ? entry.text : "",
    };
  });
}

/** Parte el texto en tandas de 50 (maximo de textos por request). */
export function chunkTexts(texts: string[], size = 50): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < texts.length; index += size) {
    chunks.push(texts.slice(index, index + size));
  }
  return chunks;
}
