"use client";

import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  errorDeRespuesta,
  mensajeDeError,
} from "@/lib/errors/mensaje-de-accion";

export type Business = { title: string; detail: string; hint: string };

export type StepFailure = {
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

export type HistoryRun = {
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

export type HistoryStep = {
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

export const STATUS_LABEL: Record<string, string> = {
  success: "Salió bien",
  error: "Falló",
  running: "Corriendo",
  pending: "Esperando",
  cancelled: "Cancelada",
  waiting_approval: "Espera aprobación",
};

export function fmtDate(value: string | Date): string {
  return new Date(value).toLocaleString("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function fmtDuration(duration: string | null): string {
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
      failure.provider?.message ? `Respuesta: ${failure.provider.message}` : "",
      failure.technical,
    ]
      .filter(Boolean)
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
      className="h-7 gap-1.5 px-2 text-xs"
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
      const fallo = mensajeDeError(
        errorDeRespuesta(response.status, data),
        "reintentar"
      );
      setMessage(`${fallo.titulo} ${fallo.detalle}`);
      return;
    }
    setMessage(
      "Reintento lanzado desde ese paso. Los pasos anteriores no se volvieron a correr."
    );
    onRetried();
  } catch (error) {
    const fallo = mensajeDeError(error, "reintentar");
    setMessage(`${fallo.titulo} ${fallo.detalle}`);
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

/**
 * Una corrida: estado, versión, pasos y reintento.
 *
 * Se usa igual en el Historial (se abre y se cierra en la lista) y en la
 * página propia de la corrida, que abre abierta y con los pasos ya cargados.
 */
export function RunCard({
  run,
  onRetried,
  initialOpen = false,
  initialSteps = null,
  linkToRun = false,
}: {
  run: HistoryRun;
  onRetried?: () => void;
  initialOpen?: boolean;
  initialSteps?: HistoryStep[] | null;
  linkToRun?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [steps, setSteps] = useState<HistoryStep[] | null>(initialSteps);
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

  useEffect(() => {
    if (open && steps === null && !loading) {
      loadSteps().catch((fallo) =>
        console.error("[history] Failed to load steps:", fallo)
      );
    }
  }, [open, steps, loading, loadSteps]);

  const toggle = () => setOpen((value) => !value);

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
      onRetried: onRetried ?? (() => null),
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
        {linkToRun && (
          <Button
            asChild
            className="h-8 gap-1.5 px-2"
            size="sm"
            variant="ghost"
          >
            <Link href={`/history/${run.id}`}>
              <ExternalLink className="h-4 w-4" />
              Abrir corrida
            </Link>
          </Button>
        )}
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
