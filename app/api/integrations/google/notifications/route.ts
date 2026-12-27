import { NextResponse } from "next/server";
import {
  getIntegrationById,
  getIntegrationsByType,
  updateIntegration,
} from "@/lib/db/integrations";
import { receiveIntegrationWebhook } from "@/lib/integration-webhooks";
import { changedEventsSince } from "@/plugins/google/calendar-watch";

export const maxDuration = 60;

/**
 * POST /api/integrations/google/notifications
 * Google manda el aviso por push con el estado en los headers y sin cuerpo.
 * Se busca la conexión dueña del canal, se leen los eventos que cambiaron
 * desde la última vez y se pasan como eventos del disparador.
 */
export async function POST(request: Request) {
  const channelId = request.headers.get("x-goog-channel-id") ?? "";
  const resourceState = request.headers.get("x-goog-resource-state") ?? "";
  if (!channelId) {
    return NextResponse.json({ error: "Missing channel" }, { status: 400 });
  }
  // El primer aviso de un canal es "sync": sólo confirma que llega.
  if (resourceState === "sync") {
    return NextResponse.json({ received: true, sync: true });
  }

  const connections = (await getIntegrationsByType("google")).filter(
    (connection) => String(connection.config.calendarChannelId ?? "") === channelId
  );
  if (connections.length === 0) {
    return NextResponse.json({ received: true, matched: 0 });
  }

  let matched = 0;
  for (const connection of connections) {
    matched += 1;
    const events = await changedEventsSince(connection);
    if (events.length > 0) {
      await receiveIntegrationWebhook(
        "google",
        connection.id,
        new Request(request.url, {
          method: "POST",
          headers: request.headers,
          body: JSON.stringify({ events }),
        })
      );
    }
    // La marca se guarda después de leer, para no perder cambios si falla.
    const fresh = await getIntegrationById(connection.id);
    if (fresh) {
      await updateIntegration(connection.id, fresh.userId, {
        config: { ...fresh.config, calendarLastCheckAt: new Date().toISOString() },
      });
    }
  }

  return NextResponse.json({ received: true, matched });
}
