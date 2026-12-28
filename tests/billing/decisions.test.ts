import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decideActivation,
  decideRun,
  decideUser,
} from "../../lib/billing/decide";
import {
  type CompanyBillingState,
  EMPTY_BILLING_STATE,
  eventEffect,
  nextState,
} from "../../lib/billing/events";
import { DEFAULT_PLANS, normalizeLimits } from "../../lib/billing/plans";
import {
  computeSignature,
  verifyPaddleSignature,
} from "../../lib/billing/signature";

const byCode = (code: string) => {
  const plan = DEFAULT_PLANS.find((entry) => entry.code === code);
  if (!plan) {
    throw new Error(`falta el plan ${code}`);
  }
  return plan;
};
const gratis = byCode("gratis").limits; // 2 flujos / 1 usuario / 200 corridas (aprobado 27/12)
const base = byCode("base").limits; // 5 / 3 / 3000
const operacion = byCode("operacion").limits; // 15 / 8 / 15000

test("billing: planes, limites y firma de Paddle", () => {
  // Planes sembrados: los números de la propuesta que Leo ya vio.
  assert.deepEqual(base, {
    maxActiveWorkflows: 5,
    maxUsers: 3,
    maxExecutionsPerMonth: 3000,
  });
  assert.deepEqual(operacion, {
    maxActiveWorkflows: 15,
    maxUsers: 8,
    maxExecutionsPerMonth: 15_000,
  });
  assert.equal(byCode("a-medida").monthlyCents, 24_900);

  // Plan gratis: los valores que se aprobaron el 27/12.
  assert.deepEqual(gratis, {
    maxActiveWorkflows: 2,
    maxUsers: 1,
    maxExecutionsPerMonth: 200,
  });

  // Ejecuciones: una corrida por debajo del tope pasa, la que llega al tope no.
  const run = (used: number, status = "active", limits = base) =>
    decideRun({ limits, enforced: true, status, used });
  assert.equal(run(2999).ok, true, "2999 de 3000 tiene que poder correr");
  const atCap = run(3000);
  assert.equal(atCap.ok, false, "3000 de 3000 no tiene que poder correr");
  assert.match(atCap.ok ? "" : atCap.error, /3000 ejecuciones/);
  assert.equal(run(0, "active", operacion).ok, true);
  assert.equal(run(14_999, "active", operacion).ok, true);
  assert.equal(run(15_000, "active", operacion).ok, false);

  // El gratis corta en 200: la 200 no entra, la 199 sí.
  assert.equal(run(199, "active", gratis).ok, true);
  const gratisAlTope = run(200, "active", gratis);
  assert.equal(gratisAlTope.ok, false);
  assert.match(gratisAlTope.ok ? "" : gratisAlTope.error, /200 ejecuciones/);

  // Sin plan cargado no se bloquea nada (las empresas de hoy siguen igual).
  assert.equal(
    decideRun({
      limits: base,
      enforced: false,
      status: "canceled",
      used: 999_999,
    }).ok,
    true
  );
  // Cancelada: no arranca aunque esté lejos del tope.
  assert.equal(run(0, "canceled").ok, false);
  // Pago pendiente: sigue corriendo (se avisa en pantalla, no se corta).
  assert.equal(run(0, "past_due").ok, true);

  // Workflows activos.
  assert.equal(
    decideActivation({
      limits: base,
      enforced: true,
      status: "active",
      used: 4,
    }).ok,
    true
  );
  assert.equal(
    decideActivation({
      limits: base,
      enforced: true,
      status: "active",
      used: 5,
    }).ok,
    false
  );
  assert.equal(
    decideActivation({
      limits: base,
      enforced: true,
      status: "active",
      used: 14,
    }).ok,
    false
  );
  assert.equal(
    decideActivation({
      limits: operacion,
      enforced: true,
      status: "active",
      used: 14,
    }).ok,
    true
  );

  // El gratis deja dos flujos activos, no tres.
  assert.equal(
    decideActivation({
      limits: gratis,
      enforced: true,
      status: "active",
      used: 1,
    }).ok,
    true
  );
  assert.equal(
    decideActivation({
      limits: gratis,
      enforced: true,
      status: "active",
      used: 2,
    }).ok,
    false
  );

  // Usuarios.
  assert.equal(
    decideUser({ limits: base, enforced: true, status: "active", used: 2 }).ok,
    true
  );
  assert.equal(
    decideUser({ limits: base, enforced: true, status: "active", used: 3 }).ok,
    false
  );
  assert.equal(
    decideUser({ limits: operacion, enforced: true, status: "active", used: 7 })
      .ok,
    true
  );

  // Límites a medida: override con null = sin tope.
  const custom = normalizeLimits({
    maxActiveWorkflows: 40,
    maxUsers: null,
    maxExecutionsPerMonth: 50_000,
  });
  assert.deepEqual(custom, {
    maxActiveWorkflows: 40,
    maxUsers: null,
    maxExecutionsPerMonth: 50_000,
  });
  assert.equal(
    decideUser({ limits: custom, enforced: true, status: "active", used: 5000 })
      .ok,
    true
  );

  // Firma del webhook: válida, cuerpo alterado, secreto ajeno, replay y sin header.
  const secret = "pdl_ntfset_test";
  const body = JSON.stringify({
    event_id: "evt_1",
    event_type: "subscription.activated",
  });
  const now = 1_800_000_000;
  const ts = String(now);
  const h1 = computeSignature(ts, body, secret);
  const check = (header: string | null, rawBody = body, nowSeconds = now) =>
    verifyPaddleSignature({ header, rawBody, secret, nowSeconds });
  assert.equal(check(`ts=${ts};h1=${h1}`), true);
  assert.equal(check(`ts=${ts};h1=${h1}`, `${body} `), false);
  assert.equal(
    verifyPaddleSignature({
      header: `ts=${ts};h1=${h1}`,
      rawBody: body,
      secret: "otro",
      nowSeconds: now,
    }),
    false
  );
  const oldTs = String(now - 60);
  assert.equal(
    check(`ts=${oldTs};h1=${computeSignature(oldTs, body, secret)}`),
    false
  );
  assert.equal(check(null), false);
  assert.equal(check("basura"), false);

  // Secuencia de webhooks de Paddle: alta, cobro, pago fallido y cancelación.
  const mapPrice = (priceId: string) => {
    if (priceId === "pri_base_m") {
      return { planCode: "base", interval: "month" as const };
    }
    if (priceId === "pri_base_y") {
      return { planCode: "base", interval: "year" as const };
    }
    if (priceId === "pri_operacion_m") {
      return { planCode: "operacion", interval: "month" as const };
    }
    return null;
  };
  const subscription = (overrides: Record<string, unknown> = {}) => ({
    id: "sub_01abc",
    status: "active",
    customer_id: "ctm_01abc",
    custom_data: { organization_id: "org-1" },
    billing_cycle: { interval: "month", frequency: 1 },
    items: [{ price: { id: "pri_base_m" } }],
    current_billing_period: {
      starts_at: "2026-12-01T00:00:00Z",
      ends_at: "2027-01-01T00:00:00Z",
    },
    ...overrides,
  });
  let state: CompanyBillingState = EMPTY_BILLING_STATE;

  // Alta: subscription.activated deja plan, estado y período.
  state = nextState(
    state,
    eventEffect("subscription.activated", subscription() as never),
    mapPrice
  );
  assert.deepEqual(
    {
      planCode: state.planCode,
      status: state.status,
      interval: state.interval,
      cancelAtPeriodEnd: state.cancelAtPeriodEnd,
      paddleSubscriptionId: state.paddleSubscriptionId,
    },
    {
      planCode: "base",
      status: "active",
      interval: "month",
      cancelAtPeriodEnd: false,
      paddleSubscriptionId: "sub_01abc",
    }
  );

  // Cobro: transaction.completed confirma activo.
  state = nextState(state, eventEffect("transaction.completed", {}), mapPrice);
  assert.equal(state.status, "active");

  // Pago fallido: past_due, el plan no cambia.
  state = nextState(
    state,
    eventEffect("transaction.payment_failed", {}),
    mapPrice
  );
  assert.equal(state.status, "past_due");
  assert.equal(state.planCode, "base");

  // Cobro posterior: vuelve a activo.
  state = nextState(state, eventEffect("transaction.completed", {}), mapPrice);
  assert.equal(state.status, "active");

  // Cambio de plan desde Paddle: el precio manda.
  state = nextState(
    state,
    eventEffect(
      "subscription.updated",
      subscription({ items: [{ price: { id: "pri_operacion_m" } }] }) as never
    ),
    mapPrice
  );
  assert.equal(state.planCode, "operacion");

  // Cancelación al final del período: sigue activo y queda marcado.
  state = nextState(
    state,
    eventEffect(
      "subscription.updated",
      subscription({
        items: [{ price: { id: "pri_operacion_m" } }],
        scheduled_change: {
          action: "cancel",
          effective_at: "2027-01-01T00:00:00Z",
        },
      }) as never
    ),
    mapPrice
  );
  assert.equal(state.cancelAtPeriodEnd, true);
  assert.equal(state.status, "active");

  // Cancelación efectiva.
  state = nextState(
    state,
    eventEffect(
      "subscription.canceled",
      subscription({
        status: "canceled",
        items: [{ price: { id: "pri_operacion_m" } }],
      }) as never
    ),
    mapPrice
  );
  assert.equal(state.status, "canceled");
  assert.equal(
    decideRun({
      limits: operacion,
      enforced: true,
      status: state.status,
      used: 0,
    }).ok,
    false
  );

  // Reembolso: se registra y no cambia el acceso.
  const refund = nextState(
    state,
    eventEffect("adjustment.created", { action: "refund" }),
    mapPrice
  );
  assert.deepEqual(refund, state);

  // Un evento más viejo que el último aplicado se descarta.
  const activo = {
    ...EMPTY_BILLING_STATE,
    planCode: "base",
    status: "active",
    lastEventAt: "2026-12-10T00:00:00Z",
  };
  const viejo = nextState(
    activo,
    eventEffect(
      "subscription.updated",
      subscription({ status: "canceled" }) as never,
      "2026-12-01T00:00:00Z"
    ),
    mapPrice
  );
  assert.equal(viejo.status, "active");
  assert.equal(viejo.lastEventAt, "2026-12-10T00:00:00Z");

  // Un cobro no resucita una cancelada ni una pausada.
  const cancelada = {
    ...EMPTY_BILLING_STATE,
    planCode: "base",
    status: "canceled",
    lastEventAt: "2026-12-10T00:00:00Z",
  };
  assert.equal(
    nextState(
      cancelada,
      eventEffect("transaction.completed", {}, "2026-12-11T00:00:00Z"),
      mapPrice
    ).status,
    "canceled"
  );
  const pausada = {
    ...EMPTY_BILLING_STATE,
    planCode: "base",
    status: "paused",
    lastEventAt: "2026-12-10T00:00:00Z",
  };
  assert.equal(
    nextState(
      pausada,
      eventEffect("transaction.completed", {}, "2026-12-11T00:00:00Z"),
      mapPrice
    ).status,
    "paused"
  );
  // Y sí recupera una past_due.
  const morosa = {
    ...EMPTY_BILLING_STATE,
    planCode: "base",
    status: "past_due",
    lastEventAt: "2026-12-10T00:00:00Z",
  };
  assert.equal(
    nextState(
      morosa,
      eventEffect("transaction.completed", {}, "2026-12-11T00:00:00Z"),
      mapPrice
    ).status,
    "active"
  );

  // Precio desconocido: conserva el plan anterior en vez de degradar.
  const unknown = nextState(
    { ...EMPTY_BILLING_STATE, planCode: "operacion", status: "active" },
    eventEffect(
      "subscription.updated",
      subscription({ items: [{ price: { id: "pri_desconocido" } }] }) as never
    ),
    mapPrice
  );
  assert.equal(unknown.planCode, "operacion");
});
