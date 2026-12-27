"use client";

import { Clock } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { AuthDialog } from "@/components/auth/dialog";
import {
  fmtDate,
  type HistoryRun,
  RunCard,
  STATUS_LABEL,
} from "@/components/history/run-card";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";
import { EmailVerification } from "../connections/email-verification";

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
                  <RunCard key={run.id} linkToRun onRetried={load} run={run} />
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
