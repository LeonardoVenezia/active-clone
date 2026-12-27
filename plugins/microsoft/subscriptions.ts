import "server-only";

import { randomBytes } from "node:crypto";
import {
  type DecryptedIntegration,
  getIntegrationsByType,
  updateIntegration,
} from "@/lib/db/integrations";
import type { MicrosoftCredentials } from "./credentials";
import { graphFetch } from "./graph-api";

// Graph corta la suscripción de mail a las 4230 minutos; se renueva antes.
const MAIL_SUBSCRIPTION_MINUTES = 4000;
const RENEW_BEFORE_MS = 12 * 60 * 60 * 1000;

export function appBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    "https://active-clone.vercel.app"
  ).replace(/\/$/, "");
}

export function notificationUrl(): string {
  return `${appBaseUrl()}/api/integrations/microsoft/notifications`;
}

function credentialsOf(integration: DecryptedIntegration): MicrosoftCredentials {
  return {
    MICROSOFT_ACCESS_TOKEN: String(integration.config.accessToken ?? ""),
    MICROSOFT_REFRESH_TOKEN: String(integration.config.refreshToken ?? ""),
  };
}

function expiration(minutes: number): string {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

type SubscriptionResponse = {
  id?: string;
  expirationDateTime?: string;
  error?: { message?: string };
};

/**
 * Deja la conexión con una suscripción viva al mail nuevo de la bandeja.
 * Crea si no hay, renueva si está por vencer. Guarda id y clientState en la
 * conexión, que es lo que después usa el webhook para validar el aviso.
 */
export async function ensureMailSubscription(
  integration: DecryptedIntegration
): Promise<boolean> {
  const credentials = credentialsOf(integration);
  if (!credentials.MICROSOFT_ACCESS_TOKEN) {
    return false;
  }
  const currentId = String(integration.config.subscriptionId ?? "");
  const currentExpiry = Date.parse(String(integration.config.subscriptionExpiresAt ?? ""));
  const clientState =
    String(integration.config.subscriptionClientState ?? "") ||
    randomBytes(16).toString("hex");

  if (currentId && !Number.isNaN(currentExpiry) && currentExpiry - RENEW_BEFORE_MS > Date.now()) {
    return true;
  }

  if (currentId) {
    const renewed = await graphFetch(
      integration.id,
      credentials,
      `/subscriptions/${encodeURIComponent(currentId)}`,
      { method: "PATCH", body: { expirationDateTime: expiration(MAIL_SUBSCRIPTION_MINUTES) } }
    );
    if (renewed.ok) {
      const data = renewed.data as SubscriptionResponse;
      await updateIntegration(integration.id, integration.userId, {
        config: {
          ...integration.config,
          subscriptionId: currentId,
          subscriptionClientState: clientState,
          subscriptionExpiresAt: data.expirationDateTime ?? expiration(MAIL_SUBSCRIPTION_MINUTES),
        },
      });
      return true;
    }
    // Suscripción muerta (vencida o revocada): se crea otra abajo.
  }

  const created = await graphFetch(integration.id, credentials, "/subscriptions", {
    method: "POST",
    body: {
      changeType: "created",
      notificationUrl: notificationUrl(),
      resource: "/me/mailFolders('inbox')/messages",
      expirationDateTime: expiration(MAIL_SUBSCRIPTION_MINUTES),
      clientState,
    },
  });
  if (!created.ok) {
    console.error("[Microsoft] No se pudo crear la suscripción:", created.error);
    return false;
  }
  const data = created.data as SubscriptionResponse;
  await updateIntegration(integration.id, integration.userId, {
    config: {
      ...integration.config,
      subscriptionId: data.id ?? "",
      subscriptionClientState: clientState,
      subscriptionExpiresAt: data.expirationDateTime ?? expiration(MAIL_SUBSCRIPTION_MINUTES),
    },
  });
  return Boolean(data.id);
}

/** Renueva (o crea) la suscripción de cada conexión de Microsoft. */
export async function renewAllMicrosoftSubscriptions(): Promise<{
  total: number;
  ok: number;
}> {
  const connections = await getIntegrationsByType("microsoft");
  let ok = 0;
  for (const connection of connections) {
    if (await ensureMailSubscription(connection)) {
      ok += 1;
    }
  }
  return { total: connections.length, ok };
}
