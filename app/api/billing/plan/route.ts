import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isBillingAdmin, priceIdFor } from "@/lib/billing/config";
import { getEntitlements } from "@/lib/billing/entitlements";
import {
  billingStorage,
  getCompanyBilling,
  getPlans,
} from "@/lib/billing/store";
import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json(
        { error: "Ingresá a tu cuenta." },
        { status: 401 }
      );
    }
    const organizationId = new URL(request.url).searchParams.get(
      "organizationId"
    );
    if (!organizationId) {
      return NextResponse.json({ error: "Falta la empresa." }, { status: 400 });
    }
    const membership = await db.query.members.findFirst({
      where: and(
        eq(members.organizationId, organizationId),
        eq(members.userId, session.user.id)
      ),
    });
    if (!membership) {
      return NextResponse.json(
        { error: "Sin acceso a esta empresa." },
        { status: 403 }
      );
    }
    const [plans, subscription, entitlements, storage] = await Promise.all([
      getPlans(),
      getCompanyBilling(organizationId),
      getEntitlements(organizationId),
      isBillingAdmin(session.user.email) ? billingStorage() : null,
    ]);
    const canManage =
      membership.role === "owner" || membership.role === "admin";
    return NextResponse.json(
      {
        plans: plans.map((plan) => ({
          code: plan.code,
          name: plan.name,
          tagline: plan.tagline,
          monthlyCents: plan.monthlyCents,
          yearlyCents: plan.yearlyCents,
          limits: plan.limits,
          custom: plan.custom,
          purchasable:
            !!priceIdFor(plan.code, "month") && !!priceIdFor(plan.code, "year"),
        })),
        subscription: subscription
          ? {
              planCode: subscription.planCode,
              status: subscription.status,
              interval: subscription.interval,
              source: subscription.source,
              cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
              currentPeriodEnd: subscription.currentPeriodEnd,
            }
          : null,
        entitlements,
        role: membership.role,
        canManage,
        // Sólo para el equipo: si esta base tiene la migración aplicada.
        ...(storage
          ? { storage: { ready: storage.ready, plans: storage.plans } }
          : {}),
        ...(isBillingAdmin(session.user.email) ? { canSetByHand: true } : {}),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[Billing] plan read failed:", error);
    return NextResponse.json(
      { error: "No pudimos leer el plan." },
      { status: 503 }
    );
  }
}
