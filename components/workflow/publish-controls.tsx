"use client";

import { History, Loader2, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ErrorEnDialogo } from "@/components/ui/error-en-dialogo";
import {
  errorDeRespuesta,
  type MensajeDeError,
  mensajeDeError,
} from "@/lib/errors/mensaje-de-accion";

type Version = {
  id: string;
  version: number;
  publishedAt: string;
  publishedBy: string | null;
  note: string | null;
  isPublished: boolean;
};

type VersionsResponse = {
  versions: Version[];
  hasChanges: boolean;
  publishedVersion: number | null;
  canPublish: boolean;
};

/**
 * Publicar y volver atrás.
 *
 * Lo que corren los disparadores es la versión publicada; el lienzo es el
 * borrador. El chip dice cuál está publicada; el diálogo lista las versiones
 * y permite traer una vieja al borrador (sin publicarla sola).
 */
export function PublishControls({
  workflowId,
  isOwner,
  disabled,
  hasUnsavedChanges,
}: {
  workflowId: string | null;
  isOwner: boolean;
  disabled?: boolean;
  hasUnsavedChanges?: boolean;
}) {
  const [data, setData] = useState<VersionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [publishError, setPublishError] = useState<MensajeDeError | null>(null);
  const [restoreError, setRestoreError] = useState<MensajeDeError | null>(null);

  const load = useCallback(async () => {
    if (!workflowId) {
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`/api/workflows/${workflowId}/versions`, {
        cache: "no-store",
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok) {
        setData(body as VersionsResponse);
      }
    } catch {
      // sin datos: el chip queda en "sin publicar" y el botón sigue disponible
    } finally {
      setLoading(false);
    }
  }, [workflowId]);

  useEffect(() => {
    load().catch((fallo) =>
      console.error("[publish] No se pudo cargar el estado:", fallo)
    );
  }, [load]);

  const publish = async () => {
    if (!workflowId) {
      return;
    }
    setPublishing(true);
    try {
      const response = await fetch(`/api/workflows/${workflowId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const fallo = mensajeDeError(
          errorDeRespuesta(response.status, body),
          "publicar"
        );
        setPublishError(fallo);
        toast.error(fallo.titulo, { description: fallo.detalle });
        return;
      }
      setPublishError(null);
      toast.success(`Publicado: ahora corre la versión ${body.version}.`);
      await load();
    } catch (error) {
      const fallo = mensajeDeError(error, "publicar");
      setPublishError(fallo);
      toast.error(fallo.titulo, { description: fallo.detalle });
    } finally {
      setPublishing(false);
    }
  };

  const restore = async (versionId: string) => {
    if (!workflowId) {
      return;
    }
    setRestoringId(versionId);
    try {
      const response = await fetch(
        `/api/workflows/${workflowId}/versions/${versionId}/restore`,
        { method: "POST" }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const fallo = mensajeDeError(
          errorDeRespuesta(response.status, body),
          "volver-a-version"
        );
        setRestoreError(fallo);
        toast.error(fallo.titulo, { description: fallo.detalle });
        return;
      }
      setRestoreError(null);
      toast.success(body.message ?? "La versión quedó en el borrador.");
      // El lienzo tiene que mostrar la versión restaurada: recargamos para no
      // dejar el borrador viejo en pantalla y pisar lo restaurado al guardar.
      setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      const fallo = mensajeDeError(error, "volver-a-version");
      setRestoreError(fallo);
      toast.error(fallo.titulo, { description: fallo.detalle });
    } finally {
      setRestoringId(null);
    }
  };

  if (!workflowId) {
    return null;
  }

  const published = data?.publishedVersion ?? null;
  const pending = hasUnsavedChanges || data?.hasChanges;

  return (
    <div className="flex items-center gap-1.5">
      <Dialog
        onOpenChange={(next) => {
          // El diálogo es controlado: si no guardamos el "abrir", el chip no
          // abre nunca y publicar queda inalcanzable.
          setOpen(next);
          if (next) {
            load().catch((fallo) =>
              console.error(
                "[publish] No se pudieron cargar las versiones:",
                fallo
              )
            );
          }
        }}
        open={open}
      >
        <DialogTrigger asChild>
          <Button
            className="h-9 gap-1.5 border px-2.5 text-xs hover:bg-black/5 dark:hover:bg-white/5"
            size="sm"
            title="Versiones publicadas"
            variant="secondary"
          >
            <History className="size-4" />
            {published === null ? "Sin publicar" : `Publicado v${published}`}
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Versiones</DialogTitle>
            <DialogDescription>
              Lo que corren los disparadores es la última versión publicada. Lo
              que ves en el lienzo es el borrador: editarlo no cambia lo que
              está corriendo.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
              <span>
                {published === null
                  ? "Este flujo nunca se publicó: hoy corre el borrador."
                  : `Publicada: versión ${published}.`}
              </span>
              {pending && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-700 text-xs dark:text-amber-400">
                  Hay cambios sin publicar
                </span>
              )}
            </div>

            {(publishError || restoreError) && (
              <ErrorEnDialogo
                error={(publishError ?? restoreError) as MensajeDeError}
              />
            )}

            {isOwner ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  className="gap-1.5"
                  disabled={publishing || disabled}
                  onClick={publish}
                  size="sm"
                  type="button"
                >
                  {publishing ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Upload className="size-4" />
                  )}
                  Publicar el borrador
                </Button>
                <span className="text-muted-foreground text-xs">
                  Publicar no toca las corridas que ya pasaron. Desde ese
                  momento, los disparadores usan esta versión.
                </span>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                Este flujo te lo compartieron: podés editarlo y correrlo, pero
                publicar lo decide quien es dueño.
              </p>
            )}

            <div className="max-h-80 space-y-2 overflow-auto">
              {loading && data === null && <p className="text-sm">Cargando…</p>}
              {data?.versions.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  Todavía no hay versiones publicadas.
                </p>
              )}
              {data?.versions.map((version) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                  key={version.id}
                >
                  <div className="min-w-0">
                    <p className="text-sm">
                      Versión {version.version}
                      {version.isPublished && (
                        <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-700 text-xs dark:text-emerald-400">
                          publicada
                        </span>
                      )}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {new Date(version.publishedAt).toLocaleString("es-AR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                      {version.publishedBy ? ` · ${version.publishedBy}` : ""}
                      {version.note ? ` · ${version.note}` : ""}
                    </p>
                  </div>
                  <Button
                    disabled={restoringId !== null}
                    onClick={() => restore(version.id)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {restoringId === version.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : null}
                    Volver a esta versión
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
