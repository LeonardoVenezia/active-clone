"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Registro } from "@/components/base-tipos";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import type { FieldDef } from "@/lib/datos/fields";

/**
 * La configuración de una base: claves y valores.
 *
 * No es una pantalla de ajustes aparte. Es la misma base, leída como pares
 * clave/valor (umbrales, textos, destinatarios): el workflow y el frontend los
 * leen desde acá con la clave. Sólo tiene sentido en una base sin campos, donde
 * el valor es un dato suelto y no un objeto.
 */

type TipoValor = "texto" | "numero" | "booleano";

function tipoDeValor(v: unknown): TipoValor {
  if (typeof v === "boolean") {
    return "booleano";
  }
  if (typeof v === "number") {
    return "numero";
  }
  return "texto";
}

function mostrarValor(v: unknown): string {
  if (v === null || v === undefined || v === "") {
    return "—";
  }
  if (typeof v === "boolean") {
    return v ? "Sí" : "No";
  }
  if (typeof v === "object") {
    return JSON.stringify(v);
  }
  return String(v);
}

function armarValor(tipo: TipoValor, texto: string): unknown {
  if (tipo === "numero") {
    return Number(texto);
  }
  if (tipo === "booleano") {
    return texto === "true";
  }
  return texto;
}

function textoDeValor(v: unknown): string {
  if (typeof v === "boolean") {
    return v ? "true" : "false";
  }
  if (v === null || v === undefined) {
    return "";
  }
  if (typeof v === "object") {
    return JSON.stringify(v);
  }
  return String(v);
}

function DialogoValor({
  baseId,
  onCerrar,
  onGuardado,
}: {
  baseId: string;
  onCerrar: () => void;
  onGuardado: () => Promise<void> | void;
}) {
  const [clave, setClave] = useState("");
  const [tipo, setTipo] = useState<TipoValor>("texto");
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      const r = await fetch(`/api/bases/${baseId}/registros`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clave: clave.trim(),
          valor: armarValor(tipo, texto),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        await onGuardado();
        onCerrar();
      } else {
        setError(d.error || "No pudimos guardar el valor.");
      }
    } catch {
      setError("No pudimos guardar el valor.");
    }
    setGuardando(false);
  }

  return (
    <Dialog onOpenChange={(abierto) => !abierto && onCerrar()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agregar valor</DialogTitle>
          <DialogDescription>
            La clave es la que leen el workflow y el frontend. Si ya existe, se
            actualiza.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="config-clave">Clave</Label>
            <Input
              id="config-clave"
              onChange={(e) => setClave(e.target.value)}
              placeholder="umbral_stock_bajo"
              value={clave}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="config-tipo">Tipo</Label>
            <select
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
              id="config-tipo"
              onChange={(e) => setTipo(e.target.value as TipoValor)}
              value={tipo}
            >
              <option value="texto">Texto</option>
              <option value="numero">Número</option>
              <option value="booleano">Sí o no</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="config-valor">Valor</Label>
            {tipo === "booleano" ? (
              <select
                className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
                id="config-valor"
                onChange={(e) => setTexto(e.target.value)}
                value={texto}
              >
                <option value="">Elegí</option>
                <option value="true">Sí</option>
                <option value="false">No</option>
              </select>
            ) : (
              <Input
                id="config-valor"
                onChange={(e) => setTexto(e.target.value)}
                type={tipo === "numero" ? "number" : "text"}
                value={texto}
              />
            )}
          </div>
          {error ? (
            <p className="text-error text-sm" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={onCerrar} variant="outline">
            Cancelar
          </Button>
          <Button disabled={guardando || !clave.trim()} onClick={guardar}>
            {guardando ? "Guardando…" : "Guardar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BaseConfiguracion({
  baseId,
  campos,
  registros,
  onCambio,
}: {
  baseId: string;
  campos: FieldDef[];
  registros: Registro[];
  onCambio: () => Promise<void> | void;
}) {
  const [agregando, setAgregando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [borrando, setBorrando] = useState<Registro | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function guardarValor(registro: Registro) {
    setOcupado(true);
    setError("");
    try {
      const r = await fetch(`/api/bases/${baseId}/registros`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clave: registro.key,
          valor: armarValor(tipoDeValor(registro.value), texto),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setEditando(null);
        await onCambio();
      } else {
        setError(d.error || "No pudimos guardar el valor.");
      }
    } catch {
      setError("No pudimos guardar el valor.");
    }
    setOcupado(false);
  }

  async function borrar(registro: Registro) {
    setOcupado(true);
    setError("");
    try {
      const r = await fetch(
        `/api/bases/${baseId}/registros?clave=${encodeURIComponent(registro.key)}`,
        { method: "DELETE" }
      );
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setBorrando(null);
        await onCambio();
      } else {
        setError(d.error || "No pudimos borrar el valor.");
      }
    } catch {
      setError("No pudimos borrar el valor.");
    }
    setOcupado(false);
  }

  if (campos.length > 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Esta base tiene campos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-muted-foreground text-sm">
          <p>
            La configuración de claves y valores va en una base sin campos: una
            clave y un dato suelto por fila (un umbral, un texto, un
            destinatario).
          </p>
          <p>
            En una base con campos, cada registro es un objeto, así que los
            valores se cargan en la solapa Registros.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {registros.length === 0
            ? "Todavía no hay valores."
            : `${registros.length} ${registros.length === 1 ? "valor" : "valores"}.`}{" "}
          El workflow y el frontend los leen por clave.
        </p>
        <Button onClick={() => setAgregando(true)}>
          <Plus className="size-4" /> Agregar valor
        </Button>
      </div>

      {error ? (
        <p className="text-error text-sm" role="alert">
          {error}
        </p>
      ) : null}

      {registros.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {registros.map((registro) => (
            <li
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
              key={registro.key}
            >
              <span className="font-mono text-sm">{registro.key}</span>
              {editando === registro.key ? (
                <div className="flex items-center gap-2">
                  <Input
                    className="h-8 w-56"
                    onChange={(e) => setTexto(e.target.value)}
                    value={texto}
                  />
                  <Button
                    disabled={ocupado}
                    onClick={() => guardarValor(registro)}
                    size="sm"
                  >
                    Guardar
                  </Button>
                  <Button
                    onClick={() => setEditando(null)}
                    size="sm"
                    variant="ghost"
                  >
                    Cancelar
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-sm">
                    {mostrarValor(registro.value)}
                  </span>
                  <Button
                    aria-label={`Editar el valor ${registro.key}`}
                    onClick={() => {
                      setEditando(registro.key);
                      setTexto(textoDeValor(registro.value));
                    }}
                    size="icon"
                    variant="ghost"
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    aria-label={`Borrar el valor ${registro.key}`}
                    onClick={() => setBorrando(registro)}
                    size="icon"
                    variant="ghost"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {agregando ? (
        <DialogoValor
          baseId={baseId}
          onCerrar={() => setAgregando(false)}
          onGuardado={onCambio}
        />
      ) : null}

      <Dialog
        onOpenChange={(abierto) => !abierto && setBorrando(null)}
        open={borrando !== null}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Borrar el valor {borrando?.key}</DialogTitle>
            <DialogDescription>
              Si un workflow o un frontend lo lee, va a dejar de encontrarlo.
              Esto no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setBorrando(null)} variant="outline">
              Cancelar
            </Button>
            <Button
              disabled={ocupado}
              onClick={() => borrando && borrar(borrando)}
              variant="destructive"
            >
              {ocupado ? "Borrando…" : "Borrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
