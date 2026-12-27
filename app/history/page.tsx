"use client";

import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { AuthDialog } from "@/components/auth/dialog";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";
import { EmailVerification } from "../connections/email-verification";

type Business = { title: string; detail: string; hint: string };

type StepFailure = {
  actionType: string;
  actionLabel: string;
  service?: string;
  attempts: number;
  retryable: boolean;
  parameter?: { key: string; value?: string };
  provider?: { status?: number; message: string };
  business: Business;
  technical: string;
};

type HistoryRun = {
  id: string;
  workflowId: string;
  workflowName: string;
  status: string;
  startedAt: string;
  completedAt: string | null;
  duration: string | null;
  triggerKind: string | null;
  workflowVersion: number | null;
  retryOfExecutionId: string | null;
  retryFromNodeId: string | null;
  failure: {
    nodeId: string;
    nodeName: string;
    business: Business;
    attempts?: number;
    streak?: number;
    notified?: boolean;
  } | null;
};

type HistoryStep = {
  id: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  status: string;
  attempts: number;
  startedAt: string;
  duration: string | null;
  error: string | null;
  failure: StepFailure | null;
};

const STATUS_LABEL: Record<string, string> = {
  success: "Salió bien",
  error: "Falló",
  running: "Corriendo",
  pending: "Esperando",
  cancelled: "Cancelada",
  waiting_approval: "Espera aprobación",
};

function fmtDate(value: string | Date): string {
  return new Date(value).toLocaleString("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function fmtDuration(duration: string | null): string {
  const ms = Number(duration);
  if (!(duration && Number.isFinite(ms))) {
    return "";
  }
  if (ms < 1000) {
    return `${ms} ms`;
  }
  if (ms < 60_000) {
    return `${(ms / 1000).toFixed(1)} s`;
  }
  return `${Math.round(ms / 60_000)} min`;
}

const COLOR_POR_ESTADO: Record<string, string> = {
  success: "bg-emerald-500",
  error: "bg-red-500",
  running: "bg-amber-500",
};

function StatusDot({ status }: { status: string }) {
  const color = COLOR_POR_ESTADO[status] ?? "bg-muted-foreground/40";
  return (
    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${color}`} />
  );
}

function CopyTechnical({ failure }: { failure: StepFailure }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const text = [
      `Acción: ${failure.actionType}${failure.actionLabel ? ` — ${failure.actionLabel}` : ""}`,
      `Intentos: ${failure.attempts}`,
      failure.parameter
        ? `Parámetro: ${failure.parameter.key}${failure.parameter.value ? ` = ${failure.parameter.value}` : ""}`
        : "",
      failure.provider
        ? `Respuesta del servicio${failure.provider.status ? ` (HTTP ${failure.provider.status})` : ""}: ${failure.provider.message}`
        : "",
      "",
      "Error completo:",
      failure.technical,
    ]
      .filter((line) => line !== "")
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Button
      className="h-8 gap-1.5 px-2.5"
      onClick={copy}
      size="sm"
      type="button"
      variant="outline"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      {copied ? "Copiado" : "Copiar error técnico"}
    </Button>
  );
}

/** El detalle de un paso fallado: qué pasó, con qué dato y qué respondió el servicio. */
function DetalleDeFalla({
  failure,
  error,
}: {
  failure: HistoryStep["failure"];
  error: string | null;
}) {
  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      {failure ? (
        <>
          <p className="text-sm">{failure.business.detail}</p>
          <p className="text-muted-foreground text-sm">
            {failure.business.hint}
          </p>
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded-md border bg-muted/30 p-2">
              <dt className="text-muted-foreground">Acción</dt>
              <dd className="break-words font-mono">
                {failure.actionType || "—"}
              </dd>
            </div>
            <div className="rounded-md border bg-muted/30 p-2">
              <dt className="text-muted-foreground">Dato que falló</dt>
              <dd className="break-words font-mono">
                {failure.parameter
                  ? `${failure.parameter.key}${failure.parameter.value ? ` = ${failure.parameter.value}` : ""}`
                  : "El servicio no indicó un dato puntual"}
              </dd>
            </div>
            <div className="rounded-md border bg-muted/30 p-2 sm:col-span-2">
              <dt className="text-muted-foreground">
                Respuesta del servicio
                {failure.provider?.status
                  ? ` (HTTP ${failure.provider.status})`
                  : ""}
              </dt>
              <dd className="break-words font-mono">
                {failure.provider?.message ?? "—"}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <CopyTechnical failure={failure} />
            {failure.retryable && (
              <span className="text-muted-foreground text-xs">
                Es una falla pasajera: se puede reintentar.
              </span>
            )}
          </div>
        </>
      ) : (
        <p className="break-words text-sm">{error}</p>
      )}
    </div>
  );
}

function StepRow({ step }: { step: HistoryStep }) {
  const [open, setOpen] = useState(step.status === "error");
  const failed = step.status === "error";
  const failure = step.failure;
  return (
    <li
      className={`rounded-lg border p-3 ${failed ? "border-red-500/40 bg-red-500/5" : "bg-background"}`}
    >
      <button
        className="flex w-full items-start gap-2 text-left"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        {open ? (
          <ChevronDown className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        )}
        <StatusDot status={step.status} />
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm ${failed ? "font-semibold" : ""}`}>
            {step.nodeName}
          </p>
          <p className="text-muted-foreground text-xs">
            {step.nodeType || "paso"}
            {step.attempts > 1 ? ` · ${step.attempts} intentos` : ""}
            {step.duration ? ` · ${fmtDuration(step.duration)}` : ""}
            {failed && failure?.service ? ` · ${failure.service}` : ""}
          </p>
          {failed && failure && (
            <p className="mt-1 text-sm">{failure.business.title}</p>
          )}
          {failed && !failure && step.error && (
            <p className="mt-1 break-words text-sm">{step.error}</p>
          )}
        </div>
      </button>

      {open && failed && (
        <DetalleDeFalla error={step.error} failure={failure} />
      )}

      {open && !failed && (step.error || step.attempts > 1) && (
        <div className="mt-3 space-y-1 border-t pt-3 text-xs">
          {step.error && <p className="break-words">{step.error}</p>}
        </div>
      )}
    </li>
  );
}

/** Pide un reintento desde el paso que falló; la corrida original no se toca. */
async function reintentarDesde(params: {
  run: HistoryRun;
  fromNodeId: string | undefined;
  setRetrying: (value: boolean) => void;
  setMessage: (value: string | null) => void;
  onRetried: () => void;
}): Promise<void> {
  const { run, fromNodeId, setRetrying, setMessage, onRetried } = params;
  if (!fromNodeId) {
    return;
  }
  setRetrying(true);
  setMessage(null);
  try {
    const response = await fetch(`/api/workflows/executions/${run.id}/retry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromNodeId }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setMessage(data.error ?? "No se pudo reintentar.");
      return;
    }
    setMessage(
      "Reintento lanzado desde ese paso. Los pasos anteriores no se volvieron a correr."
    );
    onRetried();
  } catch {
    setMessage("No se pudo reintentar.");
  } finally {
    setRetrying(false);
  }
}

/** Los pasos de la corrida, con su estado de carga. */
function ListaDePasos({
  loading,
  steps,
}: {
  loading: boolean;
  steps: HistoryStep[] | null;
}) {
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground text-sm">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando pasos…
      </p>
    );
  }
  if (!steps) {
    return;
  }
  if (steps.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Esta corrida no registró pasos.
      </p>
    );
  }
  return (
    <ol className="space-y-2">
      {steps.map((step) => (
        <StepRow key={step.id} step={step} />
      ))}
    </ol>
  );
}

/** Resumen de la falla de la corrida: qué pasó, qué hacer y si se avisó. */
function ResumenDeFalla({ failure }: { failure: HistoryRun["failure"] }) {
  if (!failure) {
    return;
  }
  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm">
      <p>{failure.business.detail}</p>
      <p className="mt-1 text-muted-foreground">{failure.business.hint}</p>
      <p className="mt-2 text-muted-foreground text-xs">
        {failure.streak && failure.streak > 1
          ? `${failure.streak} corridas seguidas con error. `
          : ""}
        {failure.notified
          ? "Se avisó por mail al dueño de la empresa."
          : "No se mandó aviso por mail."}
      </p>
    </div>
  );
}

function RunCard({
  run,
  onRetried,
}: {
  run: HistoryRun;
  onRetried: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState<HistoryStep[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadSteps = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/history/${run.id}`, {
        cache: "no-store",
      });
      const data = await response.json();
      setSteps(response.ok ? (data.steps as HistoryStep[]) : []);
      if (!response.ok) {
        setMessage(data.error ?? "No pudimos cargar la corrida.");
      }
    } catch {
      setSteps([]);
      setMessage("No pudimos cargar la corrida.");
    } finally {
      setLoading(false);
    }
  }, [run.id]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && steps === null) {
      loadSteps().catch((fallo) =>
        console.error("[history] Failed to load steps:", fallo)
      );
    }
  };

  const failingStep = useMemo(
    () => steps?.find((step) => step.status === "error") ?? null,
    [steps]
  );

  const retry = () =>
    reintentarDesde({
      run,
      fromNodeId: failingStep?.nodeId ?? run.failure?.nodeId,
      setRetrying,
      setMessage,
      onRetried,
    });

  const canRetry = run.status === "error";

  return (
    <article className="rounded-xl border p-4">
      <div className="flex items-start gap-3">
        <StatusDot status={run.status} />
        <button
          className="min-w-0 flex-1 text-left"
          onClick={toggle}
          type="button"
        >
          <p className="truncate font-semibold">{run.workflowName}</p>
          <p className="text-muted-foreground text-xs">
            {STATUS_LABEL[run.status] ?? run.status} · {fmtDate(run.startedAt)}
            {run.duration ? ` · ${fmtDuration(run.duration)}` : ""}
            {run.workflowVersion ? ` · versión ${run.workflowVersion}` : ""}
            {run.triggerKind === "retry" ? " · reintento desde un paso" : ""}
          </p>
          {run.status === "error" && run.failure && (
            <p className="mt-1 flex items-start gap-1.5 text-sm">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
              <span>
                <span className="font-medium">
                  {run.failure.business.title}.
                </span>{" "}
                Paso: {run.failure.nodeName}.
              </span>
            </p>
          )}
        </button>
        <Button
          className="h-8 px-2"
          onClick={toggle}
          size="sm"
          type="button"
          variant="ghost"
        >
          {open ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </Button>
      </div>

      {open && (
        <div className="mt-3 space-y-3 border-t pt-3">
          <ListaDePasos loading={loading} steps={steps} />

          {run.status === "error" && run.failure && (
            <ResumenDeFalla failure={run.failure} />
          )}

          {message && <p className="text-sm">{message}</p>}

          {canRetry && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="gap-1.5"
                disabled={retrying}
                onClick={retry}
                size="sm"
                type="button"
              >
                {retrying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                Reintentar desde el paso que falló
              </Button>
              <span className="text-muted-foreground text-xs">
                Usa el flujo actual y los datos que ya habían salido bien.
              </span>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default function History() {
  const { data: session, isPending } = useSession();
  const signedIn = !!session?.user && !session.user.isAnonymous;
  const [runs, setRuns] = useState<HistoryRun[] | null>(null);
  const [workflows, setWorkflows] = useState<{ id: string; name: string }[]>(
    []
  );
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const query = filter ? `?workflowId=${encodeURIComponent(filter)}` : "";
      const response = await fetch(`/api/history${query}`, {
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "No pudimos cargar el historial.");
        setRuns([]);
        return;
      }
      setRuns(data.runs as HistoryRun[]);
      setWorkflows(data.workflows ?? []);
    } catch {
      setError("No pudimos cargar el historial.");
      setRuns([]);
    }
  }, [filter]);

  useEffect(() => {
    document.title = "Historial | Active-clone";
    if (!signedIn) {
      return;
    }
    load().catch((fallo) =>
      console.error("[history] Failed to load runs:", fallo)
    );
  }, [signedIn, load]);

  // Refresco suave mientras haya una corrida en curso.
  useEffect(() => {
    if (!(signedIn && runs?.some((run) => run.status === "running"))) {
      return;
    }
    const interval = setInterval(() => {
      load().catch((fallo) =>
        console.error("[history] Failed to refresh runs:", fallo)
      );
    }, 4000);
    return () => clearInterval(interval);
  }, [signedIn, runs, load]);

  return (
    <main className="pointer-events-auto fixed inset-0 z-20 flex flex-col bg-background">
      <AppHeader />
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-bold text-2xl">Historial</h1>
              <p className="text-muted-foreground text-sm">
                Qué corrió, qué salió bien y, cuando algo falla, qué paso falló
                y por qué.
              </p>
            </div>
            {workflows.length > 0 && (
              <select
                className="h-9 rounded-md border bg-transparent px-2 text-sm"
                onChange={(event) => setFilter(event.target.value)}
                value={filter}
              >
                <option value="">Todos los flujos</option>
                {workflows.map((workflow) => (
                  <option key={workflow.id} value={workflow.id}>
                    {workflow.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {isPending && <p>Cargando…</p>}

          {!(isPending || signedIn) && (
            <div className="space-y-3 rounded-xl border p-5">
              <p className="font-semibold">
                Entrá para ver qué hicieron tus flujos.
              </p>
              <AuthDialog>
                <Button>Entrar</Button>
              </AuthDialog>
            </div>
          )}

          {signedIn && (
            <>
              {error && <p className="text-destructive text-sm">{error}</p>}
              {runs === null && <p>Cargando…</p>}
              {runs?.length === 0 && (
                <p className="text-muted-foreground">Todavía no corrió nada.</p>
              )}
              <section className="space-y-3">
                {runs?.map((run) => (
                  <RunCard key={run.id} onRetried={load} run={run} />
                ))}
              </section>

              <details className="rounded-xl border p-4">
                <summary className="flex cursor-pointer items-center gap-1.5 font-semibold">
                  <Clock className="h-4 w-4" /> Correos guardados en planilla
                </summary>
                <MailFlowRuns />
              </details>

              <EmailVerification />
            </>
          )}
        </div>
      </div>
    </main>
  );
}

/** Historial viejo del flujo de mails: se mantiene tal cual funcionaba. */
function MailFlowRuns() {
  const [rows, setRows] = useState<
    {
      message_id: string;
      row_number: number;
      status: string;
      error: string | null;
      updated_at: string;
    }[]
  >([]);
  useEffect(() => {
    fetch("/api/mail-flow", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { runs: [] }))
      .then((data) => setRows(data.runs || []))
      .catch(() => setRows([]));
  }, []);
  if (rows.length === 0) {
    return <p className="mt-2 text-muted-foreground text-sm">Sin registros.</p>;
  }
  return (
    <ul className="mt-2 space-y-2 text-sm">
      {rows.map((row) => (
        <li className="rounded-lg border p-3" key={row.message_id}>
          Outlook → Google Sheets · {STATUS_LABEL[row.status] ?? row.status} ·
          fila {row.row_number}
          <span className="text-muted-foreground">
            {" "}
            · {fmtDate(row.updated_at)}
          </span>
          {row.error && <p className="text-destructive">{row.error}</p>}
        </li>
      ))}
    </ul>
  );
}
