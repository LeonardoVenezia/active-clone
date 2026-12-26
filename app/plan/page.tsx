"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AppHeader } from "@/components/app-header";
import { AuthDialog } from "@/components/auth/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/lib/auth-client";
import {
  openPaddleCheckout,
  paddleClientConfigured,
} from "@/lib/paddle-js-client";

type Limits = {
  maxActiveWorkflows: number | null;
  maxUsers: number | null;
  maxExecutionsPerMonth: number | null;
};
type Plan = {
  code: string;
  name: string;
  tagline: string;
  monthlyCents: number;
  yearlyCents: number;
  limits: Limits;
  custom: boolean;
  purchasable: boolean;
};
type Subscription = {
  planCode: string;
  status: string;
  interval: string;
  source: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  hasPaddleCustomer: boolean;
  note: string | null;
};
type Usage = {
  activeWorkflows: number;
  users: number;
  executionsThisMonth: number;
};
type Data = {
  plans: Plan[];
  subscription: Subscription | null;
  entitlements: {
    planCode: string | null;
    status: string;
    limits: Limits | null;
    usage: Usage;
    enforced: boolean;
    blocked: boolean;
  };
  role: string;
  canManage: boolean;
  billingEnabled: boolean;
  canSetByHand: boolean;
};

const STATUS_LABEL: Record<string, string> = {
  none: "Sin plan cargado",
  trialing: "En prueba",
  active: "Activo",
  past_due: "Pago pendiente",
  paused: "Pausado",
  canceled: "Cancelado",
};

function usd(cents: number) {
  return `US$ ${Math.round(cents / 100).toLocaleString("es-AR")}`;
}

function limitText(value: number | null) {
  if (value == null) {
    return "sin límite";
  }
  return String(value);
}

function planPrice(plan: Plan, interval: "month" | "year") {
  return interval === "year" ? plan.yearlyCents : plan.monthlyCents;
}

function planName(plans: Plan[], code: string | null | undefined) {
  if (!code) {
    return "Sin plan cargado";
  }
  const found = plans.find((plan) => plan.code === code);
  return found ? found.name : code;
}

function subscriptionLine(current: Subscription | null) {
  if (!current) {
    return "Mientras no haya plan, no se aplica ningún límite.";
  }
  const parts = [STATUS_LABEL[current.status] || current.status];
  if (current.source === "manual") {
    parts.push("acordado a mano");
  }
  if (current.currentPeriodEnd) {
    const date = new Date(current.currentPeriodEnd).toLocaleDateString("es-AR");
    parts.push(`renueva el ${date}`);
  }
  return parts.join(" · ");
}

function payLabel(plan: Plan, isCurrent: boolean) {
  if (isCurrent) {
    return "Es tu plan";
  }
  if (!plan.purchasable) {
    return "Precio no cargado";
  }
  return "Elegir y pagar";
}

function UsageBar({
  label,
  used,
  max,
  hint,
}: {
  label: string;
  used: number;
  max: number | null;
  hint: string;
}) {
  const percent =
    max && max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const full = max != null && used >= max;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className={full ? "text-red-600" : "text-muted-foreground"}>
          {used} de {limitText(max)}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={full ? "h-full bg-red-500" : "h-full bg-foreground/70"}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-muted-foreground text-xs">{hint}</p>
    </div>
  );
}

function PlanCard({
  plan,
  interval,
  isCurrent,
  disabled,
  onChoose,
}: {
  plan: Plan;
  interval: "month" | "year";
  isCurrent: boolean;
  disabled: boolean;
  onChoose: (code: string) => void;
}) {
  const price = planPrice(plan, interval);
  return (
    <article
      className={`flex flex-col rounded-xl border p-5 ${isCurrent ? "border-foreground" : ""}`}
    >
      <h3 className="font-semibold">{plan.name}</h3>
      <p className="text-muted-foreground text-sm">{plan.tagline}</p>
      <p className="mt-3 font-bold text-2xl">
        {plan.custom ? "desde " : ""}
        {usd(price)}
        <span className="font-normal text-muted-foreground text-sm">
          {interval === "year" ? " / año" : " / mes"}
        </span>
      </p>
      {interval === "year" && (
        <p className="text-muted-foreground text-xs">
          equivale a {usd(Math.round(plan.yearlyCents / 12))} por mes
        </p>
      )}
      <ul className="mt-3 space-y-1 text-sm">
        <li>{limitText(plan.limits.maxActiveWorkflows)} workflows activos</li>
        <li>{limitText(plan.limits.maxUsers)} usuarios</li>
        <li>
          {plan.limits.maxExecutionsPerMonth == null
            ? "ejecuciones sin tope"
            : `${plan.limits.maxExecutionsPerMonth.toLocaleString("es-AR")} ejecuciones por mes`}
        </li>
      </ul>
      <div className="mt-auto pt-4">
        {plan.custom ? (
          <p className="text-muted-foreground text-sm">
            Se acuerda con nosotros: escribinos y lo dejamos cargado a mano.
          </p>
        ) : (
          <Button
            className="w-full"
            disabled={disabled || isCurrent}
            onClick={() => {
              onChoose(plan.code);
            }}
          >
            {payLabel(plan, isCurrent)}
          </Button>
        )}
      </div>
    </article>
  );
}

function CurrentPlanSection({
  data,
  busy,
  onOpenPortal,
}: {
  data: Data;
  busy: boolean;
  onOpenPortal: () => void;
}) {
  const current = data.subscription;
  const limits = data.entitlements.limits;
  const usage = data.entitlements.usage;
  return (
    <section className="space-y-4 rounded-xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">Plan actual</p>
          <h2 className="font-semibold text-xl">
            {planName(data.plans, current?.planCode)}
          </h2>
          <p className="text-muted-foreground text-sm">
            {subscriptionLine(current)}
          </p>
          {current?.cancelAtPeriodEnd && (
            <p className="text-amber-700 text-sm">
              La suscripción no se renueva: sigue activa hasta el final del
              período.
            </p>
          )}
          {data.entitlements.blocked && (
            <p className="text-red-600 text-sm">
              Suscripción cancelada: no arrancan nuevas corridas.
            </p>
          )}
        </div>
        {current?.hasPaddleCustomer && (
          <Button disabled={busy} onClick={onOpenPortal} variant="outline">
            Medio de pago y facturas
          </Button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <UsageBar
          hint="Los workflows activos son los que pueden dispararse. Al llegar al tope, hay que pausar uno o subir de plan."
          label="Workflows activos"
          max={limits?.maxActiveWorkflows ?? null}
          used={usage.activeWorkflows}
        />
        <UsageBar
          hint="Personas con acceso a la empresa. Para sumar una más hace falta lugar en el plan."
          label="Usuarios"
          max={limits?.maxUsers ?? null}
          used={usage.users}
        />
        <UsageBar
          hint="Corridas de este mes. Al llegar al tope no arrancan nuevas hasta el mes que viene."
          label="Ejecuciones del mes"
          max={limits?.maxExecutionsPerMonth ?? null}
          used={usage.executionsThisMonth}
        />
      </div>
    </section>
  );
}

function ManualPlanForm({
  plans,
  plan,
  status,
  note,
  busy,
  onPlan,
  onStatus,
  onNote,
  onSave,
}: {
  plans: Plan[];
  plan: string;
  status: string;
  note: string;
  busy: boolean;
  onPlan: (value: string) => void;
  onStatus: (value: string) => void;
  onNote: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <section className="space-y-3 rounded-xl border p-5">
      <div>
        <h2 className="font-semibold text-lg">Cambiar el plan a mano</h2>
        <p className="text-muted-foreground text-sm">
          Para acuerdos fuera del catálogo. No toca Paddle: deja la empresa con
          el plan y el estado que elijas.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1 text-sm">
          <span className="font-medium">Plan</span>
          <select
            aria-label="Plan"
            className="w-full rounded-md border bg-background px-3 py-2"
            onChange={(event) => onPlan(event.target.value)}
            value={plan}
          >
            {plans.map((entry) => (
              <option key={entry.code} value={entry.code}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1 text-sm">
          <span className="font-medium">Estado</span>
          <select
            aria-label="Estado de la suscripción"
            className="w-full rounded-md border bg-background px-3 py-2"
            onChange={(event) => onStatus(event.target.value)}
            value={status}
          >
            {Object.entries(STATUS_LABEL)
              .filter(([key]) => key !== "none")
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </div>
        <div className="space-y-1 text-sm">
          <span className="font-medium">Nota interna</span>
          <Input
            aria-label="Nota interna"
            onChange={(event) => onNote(event.target.value)}
            placeholder="Ej: acordado 3 meses de prueba"
            value={note}
          />
        </div>
      </div>
      <Button disabled={busy} onClick={onSave}>
        Guardar plan
      </Button>
    </section>
  );
}

export default function PlanPage() {
  const { data: session, isPending } = useSession();
  const signedIn = !!session?.user && !session.user.isAnonymous;
  const organizationId =
    (session?.session?.activeOrganizationId as string | null) || null;
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [busy, setBusy] = useState(false);
  const [manualPlan, setManualPlan] = useState("base");
  const [manualStatus, setManualStatus] = useState("active");
  const [manualNote, setManualNote] = useState("");

  const load = useCallback(async () => {
    if (!organizationId) {
      return;
    }
    setError("");
    const response = await fetch(
      `/api/billing/plan?organizationId=${encodeURIComponent(organizationId)}`
    );
    const json = await response.json();
    if (!response.ok) {
      setError(json.error || "No pudimos leer el plan.");
      return;
    }
    const payload = json as Data;
    setData(payload);
    setManualPlan(payload.subscription?.planCode || "base");
    setManualStatus(payload.subscription?.status || "active");
    setManualNote(payload.subscription?.note || "");
  }, [organizationId]);

  useEffect(() => {
    const ptxn = new URLSearchParams(window.location.search).get("_ptxn");
    if (ptxn && paddleClientConfigured()) {
      openPaddleCheckout(ptxn, () => {
        toast.success("Pago confirmado. Actualizando el plan...");
        setTimeout(() => window.location.assign("/plan"), 2500);
      }).catch((openError: Error) => {
        console.error(
          "[Plan] no se pudo abrir el checkout:",
          openError.message
        );
      });
    }
  }, []);

  useEffect(() => {
    document.title = "Plan y facturación | Active-clone";
    if (signedIn) {
      load().catch((loadError: Error) => {
        console.error("[Plan] no se pudo cargar:", loadError.message);
      });
    }
  }, [signedIn, load]);

  async function post(url: string, payload: Record<string, unknown>) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await response.json()) as Record<string, string | undefined>;
    if (!response.ok) {
      throw new Error(json.error || "Algo falló.");
    }
    return json;
  }

  function afterPaid() {
    toast.success("Pago confirmado. Actualizando el plan...");
    setTimeout(() => {
      load().catch((loadError: Error) => {
        console.error("[Plan] no se pudo recargar:", loadError.message);
      });
    }, 2500);
  }

  function pay(planCode: string) {
    if (!organizationId) {
      return;
    }
    setBusy(true);
    post("/api/billing/checkout", { organizationId, planCode, interval })
      .then(async (json) => {
        if (json.transactionId && paddleClientConfigured()) {
          const opened = await openPaddleCheckout(
            json.transactionId,
            afterPaid
          );
          if (opened) {
            return;
          }
        }
        if (json.checkoutUrl) {
          window.location.href = json.checkoutUrl;
        }
      })
      .catch((e: Error) => {
        toast.error(e.message);
      })
      .finally(() => setBusy(false));
  }

  function openPortal() {
    if (!organizationId) {
      return;
    }
    setBusy(true);
    post("/api/billing/portal", { organizationId })
      .then((json) => {
        if (json.portalUrl) {
          window.location.href = json.portalUrl;
        }
      })
      .catch((e: Error) => {
        toast.error(e.message);
      })
      .finally(() => setBusy(false));
  }

  function saveManual() {
    if (!organizationId) {
      return;
    }
    setBusy(true);
    post("/api/billing/admin/plan", {
      organizationId,
      planCode: manualPlan,
      status: manualStatus,
      interval,
      note: manualNote || null,
    })
      .then(() => {
        toast.success("Plan actualizado.");
        return load();
      })
      .catch((e: Error) => {
        toast.error(e.message);
      })
      .finally(() => setBusy(false));
  }

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: la pantalla recorre los estados de sesión, empresa y plan en un solo lugar
  function renderBody() {
    if (isPending) {
      return <p>Cargando...</p>;
    }
    if (!signedIn) {
      return (
        <div className="space-y-3 rounded-xl border p-5">
          <p className="font-semibold">
            Ingresá para ver el plan de tu empresa.
          </p>
          <AuthDialog>
            <Button>Iniciar sesión</Button>
          </AuthDialog>
        </div>
      );
    }
    if (!organizationId) {
      return (
        <div className="rounded-xl border p-5">
          <p className="font-semibold">Primero elegí una empresa.</p>
          <Link className="mt-2 inline-block underline" href="/org">
            Ir a Empresa
          </Link>
        </div>
      );
    }
    if (error) {
      return <p role="alert">{error}</p>;
    }
    if (!data) {
      return <output>Cargando plan...</output>;
    }
    return (
      <>
        <CurrentPlanSection busy={busy} data={data} onOpenPortal={openPortal} />

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-xl">Planes</h2>
            <div className="flex items-center gap-1 rounded-lg border p-1">
              <Button
                onClick={() => setInterval("month")}
                size="sm"
                variant={interval === "month" ? "default" : "ghost"}
              >
                Mensual
              </Button>
              <Button
                onClick={() => setInterval("year")}
                size="sm"
                variant={interval === "year" ? "default" : "ghost"}
              >
                Anual (2 meses gratis)
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {data.plans.map((plan) => (
              <PlanCard
                disabled={busy || !data.canManage || !data.billingEnabled}
                interval={interval}
                isCurrent={data.subscription?.planCode === plan.code}
                key={plan.code}
                onChoose={pay}
                plan={plan}
              />
            ))}
          </div>
          {!data.billingEnabled && (
            <p className="text-amber-700 text-sm">
              El cobro todavía no está conectado en este entorno: se puede
              elegir plan, pero no cobrar.
            </p>
          )}
          {!data.canManage && (
            <p className="text-muted-foreground text-sm">
              Solo el dueño o un admin de la empresa pueden contratar.
            </p>
          )}
        </section>

        {data.canSetByHand && (
          <ManualPlanForm
            busy={busy}
            note={manualNote}
            onNote={setManualNote}
            onPlan={setManualPlan}
            onSave={saveManual}
            onStatus={setManualStatus}
            plan={manualPlan}
            plans={data.plans}
            status={manualStatus}
          />
        )}
      </>
    );
  }

  return (
    <main className="pointer-events-auto fixed inset-0 z-20 flex flex-col bg-background">
      <AppHeader />
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-4xl space-y-6">
          <div>
            <h1 className="font-bold text-2xl">Plan y facturación</h1>
            <p className="mt-1 text-muted-foreground text-sm">
              El plan de la empresa define cuántos workflows pueden estar
              activos, cuántas personas entran y cuántas ejecuciones corren por
              mes.
            </p>
          </div>
          {renderBody()}
        </div>
      </div>
    </main>
  );
}
