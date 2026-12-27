// ElevenLabs API v1: https://api.elevenlabs.io/v1
// Auth: header xi-api-key. La sintesis devuelve audio binario, asi que el paso
// lo entrega en base64 (sin Buffer: el sandbox de workflows no lo tiene).
export const ELEVENLABS_API = "https://api.elevenlabs.io/v1";

export const NOT_CONFIGURED_ERROR =
  "ElevenLabs is not configured. Add the API key in Project Integrations.";

type CredentialsLike = { ELEVENLABS_API_KEY?: string };

export const DEFAULT_MODEL = "eleven_multilingual_v2";
export const MAX_TEXT = 5000;

export function hasElevenlabsCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.ELEVENLABS_API_KEY);
}

/** base64 de bytes sin Buffer. */
export function bytesToBase64(bytes: Uint8Array<ArrayBuffer>): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** El texto se corta por oracion para no pasar el maximo por request. */
export function splitText(text: string, max = MAX_TEXT): string[] {
  const value = (text ?? "").trim();
  if (!value) {
    return [];
  }
  if (value.length <= max) {
    return [value];
  }
  const parts: string[] = [];
  let current = "";
  for (const sentence of value.split(/(?<=[.!?])\s+/u)) {
    if ((current + sentence).length > max && current) {
      parts.push(current.trim());
      current = "";
    }
    if (sentence.length > max) {
      for (let index = 0; index < sentence.length; index += max) {
        parts.push(sentence.slice(index, index + max));
      }
      continue;
    }
    current += `${sentence} `;
  }
  if (current.trim()) {
    parts.push(current.trim());
  }
  return parts;
}

export type ElevenlabsVoice = { id: string; name: string; category: string };

export function parseVoices(raw: unknown): ElevenlabsVoice[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(obj.voices) ? obj.voices : [];
  return list.map((item) => {
    const voice = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    return {
      id: typeof voice.voice_id === "string" ? voice.voice_id : "",
      name: typeof voice.name === "string" ? voice.name : "",
      category: typeof voice.category === "string" ? voice.category : "",
    };
  });
}

export async function elevenlabsRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST",
  path: string,
  body?: unknown
): Promise<Response> {
  const response = await fetch(`${ELEVENLABS_API}${path}`, {
    method,
    headers: {
      "xi-api-key": credentials.ELEVENLABS_API_KEY ?? "",
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("ElevenLabs rechazo la API key");
    }
    if (response.status === 422) {
      throw new Error("ElevenLabs rechazo el texto o la voz elegida");
    }
    let message = "";
    try {
      const data = (await response.json()) as {
        detail?: { message?: string } | string;
      };
      message =
        typeof data.detail === "object" ? (data.detail?.message ?? "") : (data.detail ?? "");
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response;
}
