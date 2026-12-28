"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * El historial de un registro: una lista de cambios con fecha, quién y qué
 * campo. Se lee de la API; si la base nunca se tocó desde acá, la lista está
 * vacía y se dice, no se inventa nada.
 */

type CambioDeCampo = { campo: string; antes: unknown; despues: unknown };

type Cambio = {
  id: string;
  accion: string;
  quien: string;
  cuando: string;
  cambios: CambioDeCampo[];
};

function mostrar(v: unknown): string {
  if (v === null || v === undefined || v === "") {
    return "vacío";
  }
  if (typeof v === "boolean") {
    return v ? "Sí" : "No";
  }
  if (typeof v === "object") {
    return JSON.stringify(v);
  }
  return String(v);
}

function fecha(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function etiquetaDeAccion(accion: string): string {
  if (accion === "creado") {
    return "creó el registro";
  }
  if (accion === "borrado") {
    return "borró el registro";
  }
  return "cambió";
}

export function BaseHistorial({
  baseId,
  clave,
  onCerrar,
}: {
  baseId: string;
  clave: string;
  onCerrar: () => void;
}) {
  const [cambios, setCambios] = useState<Cambio[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await fetch(
          `/api/bases/${baseId}/historial?clave=${encodeURIComponent(clave)}`,
          { cache: "no-store" }
        );
        const d = await r.json().catch(() => ({}));
        if (!vivo) {
          return;
        }
        if (r.ok) {
          setCambios(d.cambios ?? []);
        } else {
          setError(d.error || "No pudimos leer el historial.");
        }
      } catch {
        if (vivo) {
          setError("No pudimos leer el historial.");
        }
      }
    })();
    return () => {
      vivo = false;
    };
  }, [baseId, clave]);

  return (
    <Dialog onOpenChange={(abierto) => !abierto && onCerrar()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Historial de {clave}</DialogTitle>
          <DialogDescription>
            Cada cambio con fecha, quién y qué campo. Cuando lo cambió un
            workflow, figura con el nombre del workflow.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-3 overflow-y-auto">
          {error ? (
            <p className="text-error text-sm" role="alert">
              {error}
            </p>
          ) : null}
          {cambios === null && !error ? (
            <p className="text-muted-foreground text-sm">Leyendo…</p>
          ) : null}
          {cambios?.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Todavía no hay cambios anotados para este registro.
            </p>
          ) : null}
          {cambios?.map((cambio) => (
            <div
              className="space-y-1 border-b pb-2 last:border-b-0"
              key={cambio.id}
            >
              <p className="text-sm">
                <span className="font-medium">{cambio.quien}</span>{" "}
                {etiquetaDeAccion(cambio.accion)}{" "}
                <span className="text-muted-foreground text-xs">
                  {fecha(cambio.cuando)}
                </span>
              </p>
              <ul className="space-y-0.5 pl-4 text-sm">
                {cambio.cambios.map((c) => (
                  <li key={`${cambio.id}-${c.campo}`}>
                    <span className="font-mono text-xs">{c.campo}</span>:{" "}
                    <span className="text-muted-foreground">
                      {mostrar(c.antes)}
                    </span>{" "}
                    → {mostrar(c.despues)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <Button onClick={onCerrar} variant="outline">
            Cerrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
