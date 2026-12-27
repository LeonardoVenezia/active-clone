import { NextResponse } from "next/server";
import { fetchCredentials } from "@/lib/credential-fetcher";
import { getIntegrationsByType } from "@/lib/db/integrations";
import { receiveIntegrationWebhook } from "@/lib/integration-webhooks";
import type { MicrosoftCredentials } from "@/plugins/microsoft/credentials";
import { graphFetch } from "@/plugins/microsoft/graph-api";

export const maxDuration = 60;

type Notification = {
  subscriptionId?: string;
  clientState?: string;
  changeType?: string;
  resource?: string;
  resourceData?: { id?: string };
  subject?: string;
  from?: string;
  receivedAt?: string;
  preview?: string;
};

type Payload = { value?: Notification[] };

/**
 * POST /api/integrations/microsoft/notifications
 * Graph valida el endpoint con un pedido que trae validationToken y espera que
 * se lo devolvamos tal cual, en texto plano y rapido. Los avisos reales se
 * reparten por suscripcion: cada conexion tiene la suya.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const validationToken = url.searchParams.get("validationToken");
  if (validationToken) {
    return new Response(validationToken, {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }

  let payload: Payload = {};
  const rawBody = await request.text();
  try {
    payload = JSON.parse(rawBody) as Payload;
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const bySubscription = new Map<string, Notification[]>();
  for (const item of payload.value ?? []) {
    const id = item.subscriptionId ?? "";
    if (!id) {
      continue;
    }
    bySubscription.set(id, [...(bySubscription.get(id) ?? []), item]);
  }
  if (bySubscription.size === 0) {
    return NextResponse.json({ received: true, matched: 0 });
  }

  const connections = await getIntegrationsByType("microsoft");
  let matched = 0;

  for (const connection of connections) {
    const subscriptionId = String(connection.config.subscriptionId ?? "");
    const items = bySubscription.get(subscriptionId);
    if (!items) {
      continue;
    }
    matched += 1;

    const credentials = (await fetchCredentials(connection.id)) as MicrosoftCredentials;
    const enriched: Notification[] = [];
    for (const item of items) {
      const messageId = item.resourceData?.id;
      if (!messageId) {
        continue;
      }
      const detail = await graphFetch(
        connection.id,
        credentials,
        `/me/messages/${encodeURIComponent(messageId)}?$select=subject,from,receivedDateTime,bodyPreview`
      );
      const data = detail.ok
        ? (detail.data as {
            subject?: string;
            receivedDateTime?: string;
            bodyPreview?: string;
            from?: { emailAddress?: { address?: string } };
          })
        : {};
      enriched.push({
        ...item,
        subject: data.subject ?? "",
        from: data.from?.emailAddress?.address ?? "",
        receivedAt: data.receivedDateTime ?? "",
        preview: data.bodyPreview ?? "",
      });
    }

    await receiveIntegrationWebhook(
      "microsoft",
      connection.id,
      new Request(request.url, {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify({ value: enriched }),
      })
    );
  }

  return NextResponse.json({ received: true, matched });
}
