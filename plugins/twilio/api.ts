// Twilio Programmable Messaging: https://api.twilio.com/2010-04-01
// Auth: Account SID + Auth Token por Basic auth. El cuerpo va form-encoded,
// no JSON, y WhatsApp es el mismo endpoint con el prefijo whatsapp:.
export const TWILIO_API = "https://api.twilio.com/2010-04-01";

export const NOT_CONFIGURED_ERROR =
  "Twilio is not configured. Add the Account SID and the Auth Token.";

type CredentialsLike = {
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
};

export function hasTwilioCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.TWILIO_ACCOUNT_SID && credentials.TWILIO_AUTH_TOKEN);
}

export function base64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/**
 * Deja el telefono en E.164. Acepta "+54 9 11 2345-6789", "5491123456789" o
 * "(011) 2345-6789" solo si ya viene con codigo de pais.
 */
export function normalizePhone(raw: string | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) {
    return null;
  }
  const digits = value.replace(/[^\d]/gu, "");
  // E.164: 11 a 15 digitos y el codigo de pais nunca empieza con 0. Un numero
  // local sin codigo de pais ("011 2345-6789") cae aca en vez de salir mal.
  if (digits.length < 11 || digits.length > 15 || digits.startsWith("0")) {
    return null;
  }
  return `+${digits}`;
}

/** WhatsApp en Twilio es el mismo numero con prefijo whatsapp:. */
export function withChannel(phone: string, channel: string | undefined): string {
  return (channel ?? "").toLowerCase() === "whatsapp" ? `whatsapp:${phone}` : phone;
}

export async function twilioRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST",
  path: string,
  form?: Record<string, string>
): Promise<unknown> {
  const sid = (credentials.TWILIO_ACCOUNT_SID ?? "").trim();
  if (!/^AC[0-9a-fA-F]{32}$/u.test(sid)) {
    throw new Error("El Account SID de Twilio tiene que empezar con AC");
  }
  const response = await fetch(`${TWILIO_API}/Accounts/${sid}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${base64(`${sid}:${credentials.TWILIO_AUTH_TOKEN ?? ""}`)}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      Accept: "application/json",
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Twilio rechazo el Account SID o el Auth Token");
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; code?: number };
      message = data.message ?? (data.code ? `codigo ${data.code}` : "");
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

export type TwilioMessage = {
  sid: string;
  status: string;
  to: string;
  from: string;
  body: string;
  dateCreated: string;
  errorCode: number | null;
};

export function parseMessage(raw: unknown): TwilioMessage {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    sid: typeof obj.sid === "string" ? obj.sid : "",
    status: typeof obj.status === "string" ? obj.status : "",
    to: typeof obj.to === "string" ? obj.to : "",
    from: typeof obj.from === "string" ? obj.from : "",
    body: typeof obj.body === "string" ? obj.body : "",
    dateCreated: typeof obj.date_created === "string" ? obj.date_created : "",
    errorCode: typeof obj.error_code === "number" ? obj.error_code : null,
  };
}

export function parseMessages(raw: unknown): TwilioMessage[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return Array.isArray(obj.messages) ? obj.messages.map(parseMessage) : [];
}
