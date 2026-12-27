// Redacción por valor de las credenciales de una conexión.
//
// La redacción del historial (lib/utils/redact.ts) mira nombres de campo: si el
// secreto aparece dentro de un texto, no lo ve. Y aparece: Nubefact lleva el
// token dentro de la RUTA, así que un error que devuelva la URL armada lo deja
// escrito en workflowExecutionLogs y en los logs del step handler.
//
// Acá se guardan los valores de la conexión en el momento en que se descifran y
// después se buscan tal cual en el texto, reusando el scrub por valor que ya
// existe para las variables de empresa (lib/company-variable-redaction.ts).
import { scrubCompanyValues } from "@/lib/company-variable-redaction";

/** Debajo de esto no se scrubea: son palabras cortas que aparecen en cualquier texto. */
const MIN_SECRET_LENGTH = 8;

/** Un techo para que el mapa no crezca sin fin en una instancia de larga vida. */
const MAX_INTEGRATIONS = 200;

/** Campos que se leen del usuario pero no son secretos: scrubbearlos rompe los mensajes. */
const NOT_SECRET_KEY =
  /(ENVIRONMENT|BASE_URL|STORE_URL|ACCOUNT_ID|MERCHANT_CODE|TERMINAL|_LOGIN|_USER|USER_ID)$/i;

const byIntegration = new Map<string, string[]>();

export function rememberCredentialValues(
  integrationId: string,
  credentials: Record<string, string | undefined>
): void {
  const values = Object.entries(credentials)
    .filter(([key]) => !NOT_SECRET_KEY.test(key))
    .map(([, value]) => (typeof value === "string" ? value.trim() : ""))
    .filter((value) => value.length >= MIN_SECRET_LENGTH);

  if (values.length === 0) {
    return;
  }
  if (byIntegration.size >= MAX_INTEGRATIONS && !byIntegration.has(integrationId)) {
    const oldest = byIntegration.keys().next().value;
    if (oldest) {
      byIntegration.delete(oldest);
    }
  }
  byIntegration.delete(integrationId);
  byIntegration.set(integrationId, [...new Set(values)]);
}

export function credentialValuesFor(integrationId?: string | null): string[] {
  if (!integrationId) {
    return [];
  }
  return byIntegration.get(integrationId) ?? [];
}

export function scrubCredentialValues<T>(value: T, secrets: readonly string[]): T {
  if (secrets.length === 0) {
    return value;
  }
  return scrubCompanyValues(value, secrets) as T;
}

/** Atajo: scrubea con lo registrado para esta conexión. */
export function scrubForIntegration<T>(value: T, integrationId?: string | null): T {
  return scrubCredentialValues(value, credentialValuesFor(integrationId));
}

/** Sólo para tests. */
export function forgetCredentialValues(): void {
  byIntegration.clear();
}
