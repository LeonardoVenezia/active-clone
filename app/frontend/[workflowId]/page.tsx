"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import {
  FrontendPanel,
  type PanelField,
  type PanelFuente,
  type PanelView,
} from "@/components/frontend-panel";
import { CaseFrontend, hasCaseView } from "@/components/frontend-views";
import { PanelAccessRecovery } from "@/components/panel-access-recovery";
import {
  PageRenderer,
  PageSkeleton,
  type WorkflowCallResult,
} from "@/components/render/page-renderer";
import { useSession } from "@/lib/auth-client";
import {
  panelAccessState,
  panelEnabledMessage,
  pausePanelPolling,
} from "@/lib/datos/panel-access";
import type { ResolvedPage } from "@/lib/render/resolve";

type View = PanelView;

const ESPERA_INTENTOS = 40;
const ESPERA_MS = 1500;

/** Un paso puede devolver JSON como texto: la página lo muestra como datos. */
function asJson(valor: unknown): unknown {
  if (typeof valor !== "string") {
    return valor;
  }
  try {
    return JSON.parse(valor);
  } catch {
    return valor;
  }
}

/** Espera el resultado de una corrida consultando la ruta del panel. */
async function esperarResultado(
  workflowId: string,
  executionId: string
): Promise<WorkflowCallResult> {
  for (let intento = 0; intento < ESPERA_INTENTOS; intento += 1) {
    await new Promise((resolve) => setTimeout(resolve, ESPERA_MS));
    const consulta = await fetch(
      `/api/frontend/${encodeURIComponent(workflowId)}/resultado?executionId=${encodeURIComponent(executionId)}`,
      { cache: "no-store" }
    );
    const sd = await consulta.json().catch(() => ({}));
    if (sd.status === "success") {
      // El nodo Frontend devuelve donde vive la pagina y lo que la pagina
      // muestra; aca interesa lo segundo.
      const datos =
        sd.output && typeof sd.output === "object" && "datos" in sd.output
          ? (sd.output as { datos: unknown }).datos
          : sd.output;
      return { ok: true, salida: asJson(datos) };
    }
    if (sd.status === "error" || sd.status === "cancelled") {
      return { ok: false, error: sd.error ?? "El workflow falló." };
    }
  }
  return {
    ok: false,
    error: "El workflow sigue corriendo. Volvé a intentar en un rato.",
  };
}
type Rec = {
  collection: string;
  key: string;
  value: unknown;
  updatedAt: string;
};

// Basic Frontend node page: a manual trigger button and a live table of one Datos collection.
// Title, collection and the Ejecutar button come from the workflow's Frontend node (server side).
// "Live" = refresh every 5 seconds (polling, not realtime).
export default function FrontendPage({
  params,
}: {
  params: Promise<{ workflowId: string }>;
}) {
  const { workflowId } = use(params);
  const { data: session, isPending: sessionPending } = useSession();
  const userId = session?.user?.id;
  const signedIn = !!userId && !session?.user?.isAnonymous;
  const denied = useRef(false);
  const loadVersion = useRef(0);
  const [accessDenied, setAccessDenied] = useState(false);
  const [view, setView] = useState<View | null>(null);
  const [canRun, setCanRun] = useState(false);
  const [records, setRecords] = useState<Rec[] | null>(null);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [fields, setFields] = useState<PanelField[] | null>(null);
  const [fuentes, setFuentes] = useState<PanelFuente[] | undefined>(undefined);
  const [formMessage, setFormMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  // Página json-render publicada (si el workflow tiene una): reemplaza al
  // panel genérico sin tocar sus rutas de datos ni de acciones.
  const [render, setRender] = useState<{ plan: ResolvedPage } | null>(null);
  // Primera carga: se muestra la forma de la página en vez de un hueco vacío.
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    document.title = "Panel | Active-clone";
  }, []);

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: una pasada de carga con estados de acceso, datos y página publicada
  const load = useCallback(async () => {
    loadVersion.current += 1;
    const version = loadVersion.current;
    try {
      const r = await fetch(
        `/api/datos?workflowId=${encodeURIComponent(workflowId)}`,
        { cache: "no-store" }
      );
      const d = await r.json();
      if (version !== loadVersion.current) {
        return;
      }
      denied.current = pausePanelPolling(r.status);
      setAccessDenied(denied.current);
      if (!r.ok) {
        setMessage(d.error ?? "No pudimos cargar los datos.");
        setBlocked(true);
        setCanRun(false);
        setView(null);
        setRecords([]);
        setFields(null);
        setFuentes(undefined);
        setRender(null);
        return;
      }
      setBlocked(false);
      // Una página publicada no usa colecciones: el aviso de Datos no le
      // corresponde y confundiría a quien la abre.
      setMessage(d.render?.plan ? "" : panelEnabledMessage(d.enabled));
      setView(d.view || null);
      setCanRun(!!d.canRun);
      setRecords(d.records || []);
      setFields(d.fields || null);
      setFuentes(d.sources || undefined);
      setRender(
        d.render?.plan ? { plan: d.render.plan as ResolvedPage } : null
      );
    } catch {
      if (version !== loadVersion.current) {
        return;
      }
      setMessage("No pudimos cargar los datos.");
    } finally {
      if (version === loadVersion.current) {
        setCargando(false);
      }
    }
  }, [workflowId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry the server check whenever the signed-in identity changes.
  useEffect(() => {
    // Never keep a previous account's visible data while checking a new identity.
    setView(null);
    setRecords(null);
    setFields(null);
    setFuentes(undefined);
    setCanRun(false);
    setRender(null);
    load();
    // A session change retries automatically; a denied panel waits instead of
    // repeating a 401/403 forever. The explicit retry uses the same server gate.
    const t = setInterval(() => {
      if (!denied.current) {
        load();
      }
    }, 5000);
    return () => clearInterval(t);
  }, [load, userId, signedIn]);

  async function run() {
    setRunning(true);
    setMessage("");
    try {
      const r = await fetch(
        `/api/frontend/${encodeURIComponent(workflowId)}/run`,
        { method: "POST" }
      );
      const d = await r.json().catch(() => ({}));
      setMessage(
        r.ok ? "Ejecución iniciada." : d.error || "No se pudo iniciar."
      );
      setTimeout(load, 1500);
    } catch {
      setMessage("No se pudo iniciar.");
    }
    setRunning(false);
  }

  async function submit(values: Record<string, string>): Promise<boolean> {
    setSubmitting(true);
    setFormMessage("");
    try {
      const r = await fetch(
        `/api/frontend/${encodeURIComponent(workflowId)}/submit`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ values }),
        }
      );
      const d = await r.json().catch(() => ({}));
      const okMessage = d.started
        ? "Guardado. Workflow iniciado."
        : "Guardado.";
      setFormMessage(r.ok ? okMessage : d.error || "No se pudo enviar.");
      setTimeout(load, 500);
      setSubmitting(false);
      return r.ok || !!d.saved;
    } catch {
      setFormMessage("No se pudo enviar.");
      setSubmitting(false);
      return false;
    }
  }

  // La página no hace el trabajo: manda los valores al workflow y espera acá
  // el resultado. La ejecución y sus permisos se deciden en el servidor.
  async function llamar(
    values: Record<string, string>
  ): Promise<WorkflowCallResult> {
    try {
      const r = await fetch(
        `/api/frontend/${encodeURIComponent(workflowId)}/run`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ input: values }),
        }
      );
      const d = await r.json().catch(() => ({}));
      if (!(r.ok && d.executionId)) {
        return {
          ok: false,
          error: d.error ?? "No se pudo iniciar el workflow.",
        };
      }
      return await esperarResultado(workflowId, String(d.executionId));
    } catch {
      return { ok: false, error: "No se pudo llamar al workflow." };
    }
  }

  async function act(key: string, actionId: string) {
    setActionBusy(`${key}:${actionId}`);
    setMessage("");
    try {
      const r = await fetch(
        `/api/frontend/${encodeURIComponent(workflowId)}/action`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ key, action: actionId }),
        }
      );
      const d = await r.json().catch(() => ({}));
      setMessage(
        r.ok ? "Acción aplicada." : d.error || "No se pudo aplicar la acción."
      );
      setTimeout(load, 500);
    } catch {
      setMessage("No se pudo aplicar la acción.");
    }
    setActionBusy(null);
  }

  // Superficie cliente: header mínimo de marca, sin la navegación del backoffice.
  // Si la solución declara una vista dedicada (slot `view` del nodo Solución),
  // el caso define su experiencia; si no, el panel genérico sigue siendo el fallback.
  const caseView = view && !render && hasCaseView(view) ? view : null;
  const accessState = panelAccessState(accessDenied, sessionPending, signedIn);
  return (
    <main className="pointer-events-auto fixed inset-0 z-20 flex flex-col bg-background">
      <div className="flex-1 overflow-auto">
        {accessState ? (
          <PanelAccessRecovery
            email={session?.user?.email}
            onRetry={load}
            state={accessState}
          />
        ) : null}
        {!(accessState || render || caseView) && cargando && <PageSkeleton />}
        {!accessState && render && (
          <PageRenderer
            busy={actionBusy ?? (running ? "run" : null)}
            message={message}
            onAction={act}
            onCall={llamar}
            onRun={run}
            onSubmit={submit}
            plan={render.plan}
          />
        )}
        {!accessState && caseView && (
          <CaseFrontend
            blocked={blocked}
            canRun={canRun}
            fuentes={fuentes}
            message={message}
            onRun={run}
            records={records}
            running={running}
            view={caseView}
          />
        )}
        {!(accessState || render || caseView || cargando) && (
          <FrontendPanel
            actionBusy={actionBusy}
            blocked={blocked}
            canRun={canRun}
            fields={fields}
            formMessage={formMessage}
            fuentes={fuentes}
            message={message}
            onAction={act}
            onRun={run}
            onSubmit={submit}
            records={records}
            running={running}
            submitting={submitting}
            view={view}
          />
        )}
      </div>
    </main>
  );
}
