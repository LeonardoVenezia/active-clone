import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { billingEnabled } from "@/lib/billing/config";
import { createPortalSession } from "@/lib/billing/paddle";
import { getCompanyBilling } from "@/lib/billing/store";
import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";

/** Portal de Paddle: medio de pago, facturas y cancelación. */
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
    };
    const organizationId = body.organizationId;
    if (!organizationId) {
      return NextResponse.json({ error: "Falta la empresa." }, { status: 400 });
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
      return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
    }
    const current = await getCompanyBilling(organizationId);
    if (!(current?.paddleCustomerId && billingEnabled())) {
      return NextResponse.json(
        { error: "Esta empresa todavía no tiene una suscripción de Paddle." },
        { status: 409 }
      );
    }
    const result = await createPortalSession(current.paddleCustomerId);
    if (!result.ok) {
      return NextResponse.json(
        { error: "Paddle no abrió el portal. Probá de nuevo." },
        { status: 502 }
      );
    }
    const url = result.data.urls?.general?.overview || null;
    if (!url) {
      return NextResponse.json(
        { error: "Paddle no devolvió el portal." },
        { status: 502 }
      );
    }
    return NextResponse.json({ portalUrl: url });
  } catch (error) {
    console.error("[Billing] portal error:", error);
    return NextResponse.json(
      { error: "No se pudo abrir el portal." },
      { status: 500 }
    );
  }
}
