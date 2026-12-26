import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { billingEnabled, priceIdFor } from "@/lib/billing/config";
import { createCheckoutTransaction } from "@/lib/billing/paddle";
import type { PlanInterval } from "@/lib/billing/plans";
import { findPlan, getCompanyBilling } from "@/lib/billing/store";
import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";

/** Abre un checkout de Paddle. El precio sale del panel de Paddle, no de la UI. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: permisos, catálogo y estado de la suscripción se validan en un solo lugar
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json(
        { error: "Ingresá a tu cuenta." },
        { status: 401 }
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      organizationId?: string;
      planCode?: string;
      interval?: string;
    };
    const organizationId = body.organizationId;
    const planCode = body.planCode;
    const interval: PlanInterval = body.interval === "year" ? "year" : "month";
    if (!(organizationId && planCode)) {
      return NextResponse.json(
        { error: "Elegí un plan para continuar." },
        { status: 400 }
      );
    }
    const membership = await db.query.members.findFirst({
      where: and(
        eq(members.organizationId, organizationId),
        eq(members.userId, session.user.id)
      ),
    });
    if (
      !membership ||
      (membership.role !== "owner" && membership.role !== "admin")
    ) {
      return NextResponse.json(
        { error: "Solo el dueño o un admin de la empresa pueden contratar." },
        { status: 403 }
      );
    }
    if (!billingEnabled()) {
      return NextResponse.json(
        { error: "El cobro todavía no está configurado en este entorno." },
        { status: 503 }
      );
    }
    const plan = await findPlan(planCode);
    if (!plan) {
      return NextResponse.json(
        { error: "Ese plan no existe." },
        { status: 404 }
      );
    }
    const priceId = priceIdFor(planCode, interval);
    if (!priceId) {
      return NextResponse.json(
        { error: "Ese plan todavía no tiene precio cargado en Paddle." },
        { status: 409 }
      );
    }
    const current = await getCompanyBilling(organizationId);
    if (
      current?.paddleSubscriptionId &&
      ["active", "trialing", "past_due", "paused"].includes(current.status)
    ) {
      return NextResponse.json(
        {
          error:
            "Esta empresa ya tiene una suscripción. Cambiá de plan o de medio de pago desde el portal de Paddle.",
          usePortal: true,
        },
        { status: 409 }
      );
    }
    const result = await createCheckoutTransaction({
      priceId,
      organizationId,
      userId: session.user.id,
      customerId: current?.paddleCustomerId || null,
    });
    if (!result.ok) {
      console.error("[Billing] checkout failed:", result.error);
      return NextResponse.json(
        { error: "Paddle no aceptó el checkout. No se cobró nada." },
        { status: 502 }
      );
    }
    const url = result.data.checkout?.url || null;
    if (!url) {
      return NextResponse.json(
        { error: "Paddle no devolvió el link de pago." },
        { status: 502 }
      );
    }
    return NextResponse.json({
      checkoutUrl: url,
      transactionId: result.data.id,
    });
  } catch (error) {
    console.error("[Billing] checkout error:", error);
    return NextResponse.json(
      { error: "No se pudo abrir el pago." },
      { status: 500 }
    );
  }
}
