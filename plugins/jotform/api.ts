// Jotform API: https://api.jotform.com
// Auth: header APIKEY con la API key de la cuenta (Settings, API).
export const JOTFORM_API = "https://api.jotform.com";

export const NOT_CONFIGURED_ERROR =
  "Jotform is not configured. Add the API key in Project Integrations.";

type CredentialsLike = { JOTFORM_API_KEY?: string };

export function hasJotformCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.JOTFORM_API_KEY);
}

export async function jotformRequest(
  credentials: CredentialsLike,
  path: string
): Promise<unknown> {
  const response = await fetch(`${JOTFORM_API}${path}`, {
    method: "GET",
    headers: {
      APIKEY: credentials.JOTFORM_API_KEY ?? "",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Jotform rechazo la API key");
    }
    if (response.status === 404) {
      throw new Error("No encontre el formulario o el envio");
    }
    throw new Error(`Jotform respondio HTTP ${response.status}`);
  }
  const payload = (await response.json()) as { content?: unknown; message?: string };
  if (payload.message && !payload.content) {
    throw new Error(payload.message);
  }
  return payload.content ?? {};
}

export type JotformForm = { id: string; title: string; status: string; count: number };

export function parseForm(raw: unknown): JotformForm {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    id: typeof obj.id === "string" ? obj.id : String(obj.id ?? ""),
    title: typeof obj.title === "string" ? obj.title : "",
    status: typeof obj.status === "string" ? obj.status : "",
    count: Number(obj.count) || 0,
  };
}

export function parseForms(raw: unknown): JotformForm[] {
  return Array.isArray(raw) ? raw.map(parseForm) : [];
}

export type JotformSubmission = {
  id: string;
  formId: string;
  created: string;
  answers: Record<string, string>;
};

/**
 * Jotform devuelve las respuestas como { q3: { text, answer } }, donde answer
 * puede ser string, numero, objeto o array. Aca queda un mapa legible.
 */
export function answerToText(answer: unknown): string {
  if (answer === null || answer === undefined) {
    return "";
  }
  if (typeof answer === "string") {
    return answer.trim();
  }
  if (typeof answer === "number" || typeof answer === "boolean") {
    return String(answer);
  }
  if (Array.isArray(answer)) {
    return answer.map(answerToText).filter(Boolean).join(", ");
  }
  if (typeof answer === "object") {
    const obj = answer as Record<string, unknown>;
    const inner = obj.answer ?? obj.text ?? obj.value;
    return answerToText(inner);
  }
  return "";
}

export function parseSubmission(raw: unknown): JotformSubmission {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const answers =
    obj.answers && typeof obj.answers === "object" && !Array.isArray(obj.answers)
      ? (obj.answers as Record<string, unknown>)
      : {};
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(answers)) {
    const entry = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    const label =
      typeof entry.text === "string" && entry.text.trim()
        ? entry.text.trim()
        : key;
    const text = answerToText(entry.answer ?? entry);
    if (text) {
      flat[label] = text;
    }
  }
  return {
    id: typeof obj.id === "string" ? obj.id : String(obj.id ?? ""),
    formId: typeof obj.form_id === "string" ? obj.form_id : String(obj.form_id ?? ""),
    created: typeof obj.created_at === "string" ? obj.created_at : "",
    answers: flat,
  };
}

export function parseSubmissions(raw: unknown): JotformSubmission[] {
  return Array.isArray(raw) ? raw.map(parseSubmission) : [];
}
