"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type BuildJobView = {
  id: string;
  status:
    | "queued"
    | "running"
    | "done"
    | "partial"
    | "failed"
    | "canceled"
    | "awaiting_approval";
  phase: string;
  phaseLabel: string;
  detail: string;
  nodes: {
    id: string;
    type?: string;
    data?: { label?: string; type?: string; config?: Record<string, unknown> };
  }[];
  edges: { id?: string; source: string; target: string }[];
  name: string;
  text: string;
  /** La forma en palabras, arriba del contador. */
  outline?: string;
  missing: string[];
  rounds: number;
  elapsedMs: number;
  canCancel: boolean;
  result: {
    validation: string[];
    timedOut: boolean;
    interrupted: boolean;
    closeReason: string;
  } | null;
};

/**
 * Sigue un armado en segundo plano.
 *
 * El estado vive en el servidor: al montar consulta el trabajo del flujo, y
 * mientras está corriendo vuelve a preguntar cada 1,5 s. Si la pestaña se
 * cerró y se vuelve a abrir, retoma donde está.
 */
/** Un trabajo que todavía puede avanzar solo. */
function esActivo(status: string): boolean {
  return status === "queued" || status === "running";
}

export function useBuildJob(
  workflowId: string,
  onFinish: (job: BuildJobView) => void
) {
  const [job, setJob] = useState<BuildJobView | null>(null);
  const finished = useRef<string>("");
  const sawRunning = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callback = useRef(onFinish);
  callback.current = onFinish;
  const stop = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const poll = useCallback(async () => {
    stop();
    try {
      const r = await fetch(
        `/api/workflow-chat/build?workflowId=${encodeURIComponent(workflowId)}`,
        {
          cache: "no-store",
        }
      );
      if (!r.ok) {
        throw new Error("no status");
      }
      const d = (await r.json()) as { job: BuildJobView | null };
      const next = d.job ?? null;
      if (!next) {
        setJob(null);
        return;
      }
      // Esperando el OK: se muestra y no se sondea; el trabajo no avanza solo.
      if (next.status === "awaiting_approval") {
        setJob(next);
        stop();
        return;
      }
      if (esActivo(next.status)) {
        sawRunning.current = true;
        setJob(next);
        timer.current = setTimeout(() => {
          poll().catch(() => null);
        }, 1500);
        return;
      }
      // Un trabajo viejo ya terminado no se vuelve a aplicar: su texto ya está en el historial.
      if (!sawRunning.current) {
        setJob(null);
        return;
      }
      setJob(next);
      if (finished.current !== next.id) {
        finished.current = next.id;
        sawRunning.current = false;
        callback.current(next);
      }
    } catch {
      timer.current = setTimeout(() => {
        poll().catch(() => null);
      }, 3000);
    }
  }, [workflowId, stop]);
  const attach = useCallback(() => {
    sawRunning.current = true;
    poll().catch(() => null);
  }, [poll]);
  const cancel = useCallback(async (id: string) => {
    await fetch("/api/workflow-chat/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel", jobId: id }),
    }).catch(() => null);
  }, []);
  useEffect(() => {
    poll().catch(() => null);
    return stop;
  }, [poll, stop]);
  return { job, attach, cancel };
}
