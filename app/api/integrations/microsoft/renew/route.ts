import { NextResponse } from "next/server";
import { renewAllMicrosoftSubscriptions } from "@/plugins/microsoft/subscriptions";

export const maxDuration = 60;

/**
 * GET /api/integrations/microsoft/renew
 * Lo llama el cron diario: renueva las suscripciones de mail antes de que
 * venzan (Graph las corta a las 4230 minutos) y crea la que falte, por
 * ejemplo la de una conexion hecha antes de que existiera el disparador.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = request.headers.get("authorization") ?? "";
    if (header !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const result = await renewAllMicrosoftSubscriptions();
  return NextResponse.json(result);
}
