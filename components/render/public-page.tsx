"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PageRenderer,
  PageSkeleton,
  type WorkflowCallResult,
} from "@/components/render/page-renderer";
import type { ResolvedPage } from "@/lib/render/resolve";

/**
 * La página publicada, del lado del navegador.
 *
 * No sabe de empresas ni de sesiones: pide los datos y manda las acciones a
 * /api/f/<slug>/*, que deciden todo en el servidor a partir de la publicación.
 * El slug es lo único que viaja.
 */

type Respuesta = {
  render?: { plan: ResolvedPage };
  error?: string;
};

const ESPERA_INTENTOS = 40;
const ESPERA_MS = 1500;

export function PublicPage({ slug }: { slug: string }) {
  const [plan, setPlan] = useState<ResolvedPage | null>(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const base = `/api/f/${encodeURIComponent(slug)}`;

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(`${base}/datos`, { cache: "no-store" });
      const d = (await r.json().catch(() => ({}))) as Respuesta;
      if (!r.ok) {
        setError(d.error ?? "No pudimos cargar la página.");
        return;
      }
      setPlan(d.render?.plan ?? null);
      setError("");
    } catch {
      setError("No pudimos cargar la página.");
    }
  }, [base]);

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 5000);
    return () => clearInterval(t);
  }, [cargar]);

  const correr = useCallback(async (): Promise<string | null> => {
    const r = await fetch(`${base}/run`, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMensaje(d.error ?? "No se pudo iniciar.");
      return null;
    }
    return typeof d.executionId === "string" ? d.executionId : null;
  }, [base]);

  const esperar = useCallback(
    async (executionId: string): Promise<WorkflowCallResult> => {
      for (let i = 0; i < ESPERA_INTENTOS; i += 1) {
        await new Promise((res) => setTimeout(res, ESPERA_MS));
        const r = await fetch(
          `${base}/resultado?executionId=${encodeURIComponent(executionId)}`,
          { cache: "no-store" }
        );
        const d = await r.json().catch(() => ({}));
        if (d.status === "success") {
          return { ok: true, salida: d.output ?? null };
        }
        if (d.status === "error" || d.status === "cancelled") {
          return { ok: false, error: d.error ?? "El workflow falló." };
        }
      }
      return {
        ok: false,
        error: "El workflow sigue corriendo. Probá en un rato.",
      };
    },
    [base]
  );

  async function enviar(values: Record<string, string>): Promise<boolean> {
    setOcupado("form");
    try {
      const r = await fetch(`${base}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ values }),
      });
      const d = await r.json().catch(() => ({}));
      setMensaje(r.ok ? "Guardado." : (d.error ?? "No se pudo enviar."));
      await cargar();
      return r.ok;
    } catch {
      setMensaje("No se pudo enviar.");
      return false;
    } finally {
      setOcupado(null);
    }
  }

  async function llamar(
    values: Record<string, string>
  ): Promise<WorkflowCallResult> {
    setOcupado("form");
    try {
      const r = await fetch(`${base}/run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: values }),
      });
      const d = await r.json().catch(() => ({}));
      if (!(r.ok && d.executionId)) {
        return {
          ok: false,
          error: d.error ?? "No se pudo llamar al workflow.",
        };
      }
      return await esperar(String(d.executionId));
    } catch {
      return { ok: false, error: "No se pudo llamar al workflow." };
    } finally {
      setOcupado(null);
    }
  }

  async function accionDeFila(key: string, accion: string) {
    setOcupado(`${key}:${accion}`);
    try {
      const r = await fetch(`${base}/action`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key, action: accion }),
      });
      const d = await r.json().catch(() => ({}));
      setMensaje(r.ok ? "Listo." : (d.error ?? "No se pudo aplicar."));
      await cargar();
    } catch {
      setMensaje("No se pudo aplicar.");
    } finally {
      setOcupado(null);
    }
  }

  async function ejecutar() {
    setOcupado("run");
    setMensaje("");
    const id = await correr();
    if (id) {
      setMensaje("Ejecución iniciada.");
      await cargar();
    }
    setOcupado(null);
  }

  if (error) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <p className="text-muted-foreground text-sm">{error}</p>
      </main>
    );
  }
  if (!plan) {
    return (
      <main className="min-h-screen bg-background">
        <PageSkeleton />
      </main>
    );
  }
  return (
    <main className="min-h-screen bg-background text-foreground">
      <PageRenderer
        busy={ocupado}
        message={mensaje}
        onAction={accionDeFila}
        onCall={llamar}
        onRun={ejecutar}
        onSubmit={enviar}
        plan={plan}
      />
    </main>
  );
}
