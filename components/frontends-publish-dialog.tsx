"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Publicar un frontend: elegir el workflow que corren sus botones, quién entra
 * y, si es con clave, la clave. Publicar y despublicar viven acá para que la
 * lista quede simple.
 */

export type AccesoFrontend = "publico" | "clave" | "miembros";

export type FrontendPublicable = {
  id: string;
  nombre: string;
  proyectoId: string | null;
  workflowId: string | null;
  access: AccesoFrontend;
  publicado: boolean;
  slug: string | null;
};

type Flujo = { id: string; nombre: string; proyectoId: string | null };

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function DialogoDePublicacion({
  frontend,
  flujos,
  onClose,
  onSaved,
}: {
  frontend: FrontendPublicable;
  flujos: Flujo[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [acceso, setAcceso] = useState<AccesoFrontend>(frontend.access);
  const [clave, setClave] = useState("");
  const [flujoId, setFlujoId] = useState(frontend.workflowId ?? "");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");

  const textoGuardar = frontend.publicado
    ? "Guardar y mantener publicada"
    : "Publicar";

  async function guardar(publicar: boolean) {
    setGuardando(true);
    setAviso("");
    try {
      const r = await fetch(
        `/api/frontends/${encodeURIComponent(frontend.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            access: acceso,
            workflowId: flujoId || null,
            ...(clave.trim() ? { clave: clave.trim() } : {}),
            publicar,
          }),
        }
      );
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        await onSaved();
        onClose();
      } else {
        setAviso(d.error || "No pudimos guardar.");
      }
    } catch {
      setAviso("No pudimos guardar.");
    }
    setGuardando(false);
  }

  return (
    <Dialog
      onOpenChange={(v) => {
        if (!v) {
          onClose();
        }
      }}
      open
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{frontend.nombre}</DialogTitle>
          <DialogDescription>
            Elegí quién entra. Publicar deja la página en su propia URL.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="frontend-flujo">
              Workflow que corren sus botones
            </Label>
            <select
              className={SELECT_CLASS}
              id="frontend-flujo"
              onChange={(e) => setFlujoId(e.target.value)}
              value={flujoId}
            >
              <option value="">Sin elegir</option>
              {flujos
                .filter((f) => f.proyectoId === frontend.proyectoId)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nombre}
                  </option>
                ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="frontend-acceso">Quién entra</Label>
            <select
              className={SELECT_CLASS}
              id="frontend-acceso"
              onChange={(e) => setAcceso(e.target.value as AccesoFrontend)}
              value={acceso}
            >
              <option value="miembros">Sólo miembros de la empresa</option>
              <option value="clave">Cualquiera con la clave</option>
              <option value="publico">Público: cualquiera con el link</option>
            </select>
          </div>
          {acceso === "clave" ? (
            <div className="space-y-1.5">
              <Label htmlFor="frontend-clave">Clave</Label>
              <Input
                id="frontend-clave"
                onChange={(e) => setClave(e.target.value)}
                placeholder={
                  frontend.access === "clave"
                    ? "Dejalo vacío para mantener la actual"
                    : "Al menos 6 caracteres"
                }
                type="password"
                value={clave}
              />
            </div>
          ) : null}
          {aviso ? (
            <p className="text-error text-sm" role="alert">
              {aviso}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          {frontend.publicado ? (
            <Button
              disabled={guardando}
              onClick={() => guardar(false)}
              variant="outline"
            >
              Despublicar
            </Button>
          ) : null}
          <Button disabled={guardando} onClick={() => guardar(true)}>
            {guardando ? "Guardando…" : textoGuardar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PublicarFrontend({
  frontend,
  flujos,
  onClose,
  onSaved,
}: {
  frontend: FrontendPublicable | null;
  flujos: Flujo[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  if (!frontend) {
    return null;
  }
  // La key hace que el diálogo arranque con los valores del frontend elegido.
  return (
    <DialogoDePublicacion
      flujos={flujos}
      frontend={frontend}
      key={frontend.id}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
