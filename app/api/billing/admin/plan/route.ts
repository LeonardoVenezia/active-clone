import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isBillingAdmin } from "@/lib/billing/config";
import { normalizeLimits } from "@/lib/billing/plans";
import { findPlan, setManualPlan } from "@/lib/billing/store";

const STATUSES = new Set([
  "trialing",
  "active",
  "past_due",
  "paused",
  "canceled",
  "none",
]);

/** Cambio de plan a mano. Sólo para BILLING_ADMIN_EMAILS. */
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json(
        { error: "Ingresá a tu cuenta." },
        { status: 401 }
      );
    }
    if (!isBillingAdmin(session.user.email)) {
      return NextResponse.json(
        { error: "Esta pantalla es sólo para el equipo." },
        { status: 403 }
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      organizationId?: string;
      planCode?: string;
      status?: string;
      interval?: string;
      note?: string | null;
      limits?: unknown;
    };
    if (!(body.organizationId && body.planCode)) {
      return NextResponse.json(
        { error: "Elegí empresa y plan." },
        { status: 400 }
      );
    }
    const plan = await findPlan(body.planCode);
    if (!plan) {
      return NextResponse.json(
        { error: "Ese plan no existe." },
        { status: 404 }
      );
    }
    const row = await setManualPlan({
      organizationId: body.organizationId,
      planCode: body.planCode,
      status: body.status && STATUSES.has(body.status) ? body.status : "active",
      interval: body.interval === "year" ? "year" : "month",
      note: body.note ?? null,
      limitsOverride: body.limits ? normalizeLimits(body.limits) : null,
      updatedBy: session.user.email || session.user.id,
    });
    return NextResponse.json({ subscription: row });
  } catch (error) {
    console.error("[Billing] manual plan failed:", error);
    return NextResponse.json(
      { error: "No se pudo guardar el plan." },
      { status: 500 }
    );
  }
}
