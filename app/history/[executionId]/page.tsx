"use client";

import { ArrowLeft, Check, Copy, Loader2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import {
  fmtDate,
  fmtDuration,
  type HistoryRun,
  type HistoryStep,
  RunCard,
  STATUS_LABEL,
} from "@/components/history/run-card";
import { Button } from "@/components/ui/button";

type Corrida = { run: HistoryRun; steps: HistoryStep[] };

/**
 * Una corrida con URL propia: /history/<executionId>.
 *
 * Sirve para abrirla desde el Historial, mandarla por chat o guardarla en un
 * ticket: el detalle de los pasos es el mismo que se ve en la lista.
 */
export default function CorridaPage() {
  const params = useParams<{ executionId: string }>();
  const executionId = params?.executionId;
  const [corrida, setCorrida] = useState<Corrida | null>(null);
  const [error, setError] = useState<{ mensaje: string; ayuda: string } | null>(
    null
  );
  const [cargando, setCargando] = useState(true);
  const [copiado, setCopiado] = useState(false);

  const cargar = useCallback(async () => {
    if (!executionId) {
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const response = await fetch(`/api/history/${executionId}`, {
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) {
        setError({
          mensaje: "No encontramos esta corrida.",
          ayuda:
            "Puede que se haya borrado junto con su flujo. Mirá el historial completo para ver las que sí están.",
        });
        return;
      }
      if (response.status === 401 || response.status === 403) {
        setError({
          mensaje: "No podés ver esta corrida.",
          ayuda:
            "Entrá con la cuenta dueña del flujo o pedile acceso a quien lo creó.",
        });
        return;
      }
      if (!response.ok) {
        setError({
          mensaje: "No pudimos cargar la corrida.",
          ayuda:
            "Probá de nuevo en un momento. Si sigue pasando, contanos qué flujo era.",
        });
        return;
      }
      setCorrida({
        run: data.run as HistoryRun,
        steps: (data.steps ?? []) as HistoryStep[],
      });
    } catch {
      setError({
        mensaje: "No pudimos cargar la corrida.",
        ayuda: "Revisá tu conexión y probá de nuevo.",
      });
    } finally {
      setCargando(false);
    }
  }, [executionId]);

  useEffect(() => {
    cargar().catch((fallo) =>
      console.error("[corrida] Failed to load run:", fallo)
    );
  }, [cargar]);

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  };

  return (
    <main className="pointer-events-auto fixed inset-0 z-20 flex flex-col bg-background">
      <AppHeader />
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="space-y-1">
            <Link
              className="inline-flex items-center gap-1.5 text-muted-foreground text-sm hover:underline"
              href="/history"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Historial
            </Link>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="font-bold text-2xl">
                  {corrida ? corrida.run.workflowName : "Corrida"}
                </h1>
                {corrida && (
                  <p className="text-muted-foreground text-sm">
                    {STATUS_LABEL[corrida.run.status] ?? corrida.run.status} ·{" "}
                    {fmtDate(corrida.run.startedAt)}
                    {corrida.run.duration
                      ? ` · ${fmtDuration(corrida.run.duration)}`
                      : ""}
                    {corrida.run.workflowVersion
                      ? ` · versión ${corrida.run.workflowVersion}`
                      : ""}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  className="h-8 gap-1.5 px-2 text-xs"
                  onClick={copiarLink}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {copiado ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiado ? "Link copiado" : "Copiar link"}
                </Button>
                {corrida && (
                  <Button
                    asChild
                    className="h-8 px-2 text-xs"
                    size="sm"
                    variant="ghost"
                  >
                    <Link href={`/workflows/${corrida.run.workflowId}`}>
                      Abrir el flujo
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {cargando && (
            <p className="flex items-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando la corrida…
            </p>
          )}

          {error && (
            <div className="space-y-2 rounded-xl border p-4">
              <p className="font-semibold">{error.mensaje}</p>
              <p className="text-muted-foreground text-sm">{error.ayuda}</p>
              <div className="flex gap-2 pt-1">
                <Button onClick={() => cargar()} size="sm" type="button">
                  Probar de nuevo
                </Button>
                <Button asChild size="sm" type="button" variant="outline">
                  <Link href="/history">Ir al historial</Link>
                </Button>
              </div>
            </div>
          )}

          {corrida && (
            <RunCard
              initialOpen
              initialSteps={corrida.steps}
              onRetried={() => cargar()}
              run={corrida.run}
            />
          )}
        </div>
      </div>
    </main>
  );
}
