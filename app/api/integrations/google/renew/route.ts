import { NextResponse } from "next/server";
import { renewAllCalendarWatches } from "@/plugins/google/calendar-watch";

export const maxDuration = 60;

/**
 * GET /api/integrations/google/renew
 * Cron diario: renueva los canales de push del calendario antes de que venzan
 * (Google los corta a los 7 días) y crea el que falte.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = request.headers.get("authorization") ?? "";
    if (header !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const result = await renewAllCalendarWatches();
  return NextResponse.json(result);
}
