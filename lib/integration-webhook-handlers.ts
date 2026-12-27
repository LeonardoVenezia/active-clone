import "server-only";
import type { IntegrationWebhookHandler } from "@/plugins/registry";

export async function loadWebhookHandler(type: string): Promise<IntegrationWebhookHandler> {
  switch(type) {
    case "mercadopago": return (await import("@/plugins/mercadopago/webhook")).mercadoPagoWebhook;
    case "tiendanube": return (await import("@/plugins/tiendanube/webhook")).tiendanubeWebhook;
    case "whatsapp": return (await import("@/plugins/whatsapp/webhook")).whatsappWebhook;
    case "vtex": return (await import("@/plugins/vtex/webhook")).vtexWebhook;
    case "mercadolibre": return (await import("@/plugins/mercadolibre/webhook")).mercadolibreWebhook;
    case "telegram": return (await import("@/plugins/telegram/webhook")).telegramWebhook;
    case "chatwoot": return (await import("@/plugins/chatwoot/webhook")).chatwootWebhook;
    case "microsoft": return (await import("@/plugins/microsoft/webhook")).microsoftWebhook;
    case "google": return (await import("@/plugins/google/webhook")).googleWebhook;
    default: throw new Error("Webhooks not supported");
  }
}
