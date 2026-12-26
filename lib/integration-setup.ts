import "server-only";

import { randomBytes } from "node:crypto";
import { buildSetWebhook, telegramFetch } from "@/plugins/telegram/api";

/**
 * Trabajo por integración que ocurre fuera del formulario de credenciales:
 * preparar el config al guardar (valores que genera el servidor) y avisarle al
 * proveedor cuál es la URL de sus avisos.
 *
 * Sólo Telegram lo usa hoy. Si un proveedor falla acá, la conexión igual queda
 * guardada: se devuelve el motivo y la persona puede reintentar con "Probar
 * conexión".
 */

export type IntegrationSetupResult = {
  registered?: boolean;
  error?: string;
};

type IntegrationSetup = {
  /** Completa el config antes de guardarlo (nunca sobreescribe lo que ya vino). */
  prepareConfig?: (
    config: Record<string, unknown>
  ) => Record<string, unknown>;
  /** Se ejecuta después de guardar la conexión. */
  afterCreate?: (params: {
    integrationId: string;
    config: Record<string, unknown>;
    origin: string;
  }) => Promise<IntegrationSetupResult>;
};

/** URL de avisos de una conexión: es la que el proveedor debe llamar. */
export function integrationWebhookUrl(
  origin: string,
  type: string,
  integrationId: string
): string {
  return `${origin}/api/integrations/webhooks/${type}/${integrationId}`;
}

/** Registra (o re-registra) el webhook del bot apuntando a esta conexión. */
export async function registerTelegramWebhook(params: {
  integrationId: string;
  config: Record<string, unknown>;
  origin: string;
}): Promise<IntegrationSetupResult> {
  const token =
    typeof params.config.botToken === "string" ? params.config.botToken : "";
  const secret =
    typeof params.config.webhookSecret === "string"
      ? params.config.webhookSecret
      : "";
  if (!token) {
    return { registered: false, error: "Falta el token del bot." };
  }
  if (!secret) {
    return { registered: false, error: "Falta el secreto del webhook." };
  }

  const result = await telegramFetch(
    token,
    "setWebhook",
    buildSetWebhook({
      origin: params.origin,
      integrationId: params.integrationId,
      secret,
    })
  );

  return result.ok
    ? { registered: true }
    : { registered: false, error: result.error };
}

const SETUPS: Record<string, IntegrationSetup> = {
  telegram: {
    prepareConfig: (config) =>
      typeof config.webhookSecret === "string" && config.webhookSecret !== ""
        ? config
        : { ...config, webhookSecret: randomBytes(24).toString("base64url") },
    afterCreate: registerTelegramWebhook,
  },
};

/** Devuelve el mismo tipo de config que recibe: sólo agrega valores generados. */
export function prepareIntegrationConfig<T extends Record<string, unknown>>(
  type: string,
  config: T
): T {
  const setup = SETUPS[type];
  if (!setup?.prepareConfig) {
    return config;
  }
  return setup.prepareConfig(config) as T;
}

export async function runIntegrationSetup(
  type: string,
  params: {
    integrationId: string;
    config: Record<string, unknown>;
    origin: string;
  }
): Promise<IntegrationSetupResult> {
  const setup = SETUPS[type];
  if (!setup?.afterCreate) {
    return {};
  }
  return setup.afterCreate(params);
}
