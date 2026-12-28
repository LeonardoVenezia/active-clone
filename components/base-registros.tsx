"use client";

import { History, Trash2 } from "lucide-react";
import { useState } from "react";
import { BaseHistorial } from "@/components/base-historial";
import type { Registro } from "@/components/base-tipos";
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { FieldDef } from "@/lib/datos/fields";

/**
 * Los registros de una base: la tabla y el alta.
 *
 * Si la base tiene campos, cada registro es un objeto con esos campos y el
 * formulario se arma solo. Si no tiene campos, se guarda un valor cualquiera
 * (texto o JSON), como hasta ahora.
 */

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

function fechaCorta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function valorDeFila(registro: Registro, campo: FieldDef): unknown {
  if (typeof registro.value !== "object" || registro.value === null) {
    return;
  }
  return (registro.value as Record<string, unknown>)[campo.name];
}

function ControlDeCampo({
  campo,
  onCambio,
  valor,
}: {
  campo: FieldDef;
  onCambio: (v: string) => void;
  valor: string;
}) {
  const id = `valor-${campo.name}`;
  if (campo.rules?.opciones?.length) {
    return (
      <select
        className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        id={id}
        onChange={(e) => onCambio(e.target.value)}
        value={valor}
      >
        <option value="">Sin dato</option>
        {campo.rules.opciones.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }
  if (campo.type === "booleano") {
    return (
      <select
        className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        id={id}
        onChange={(e) => onCambio(e.target.value)}
        value={valor}
      >
        <option value="">Sin dato</option>
        <option value="true">Sí</option>
        <option value="false">No</option>
      </select>
    );
  }
  if (campo.type === "fecha") {
    return (
      <Input
        id={id}
        onChange={(e) => onCambio(e.target.value)}
        type="date"
        value={valor}
      />
    );
  }
  if (campo.type === "numero") {
    return (
      <Input
        id={id}
        onChange={(e) => onCambio(e.target.value)}
        type="number"
        value={valor}
      />
    );
  }
  return (
    <Input id={id} onChange={(e) => onCambio(e.target.value)} value={valor} />
  );
}

/** Arma el valor a guardar: objeto con los campos, o el texto/JSON suelto. */
function armarValor(
  campos: FieldDef[],
  valores: Record<string, string>,
  suelto: string
): unknown {
  if (campos.length === 0) {
    const texto = suelto.trim();
    if (texto === "") {
      return "";
    }
    try {
      return JSON.parse(texto);
    } catch {
      return texto;
    }
  }
  const objeto: Record<string, unknown> = {};
  for (const campo of campos) {
    const crudo = valores[campo.name] ?? "";
    if (crudo === "") {
      continue;
    }
    if (campo.type === "numero") {
      objeto[campo.name] = Number(crudo);
    } else if (campo.type === "booleano") {
      objeto[campo.name] = crudo === "true";
    } else {
      objeto[campo.name] = crudo;
    }
  }
  return objeto;
}

function DialogoRegistro({
  baseId,
  campos,
  onCerrar,
  onGuardado,
}: {
  baseId: string;
  campos: FieldDef[];
  onCerrar: () => void;
  onGuardado: () => Promise<void> | void;
}) {
  const [clave, setClave] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});
  const [suelto, setSuelto] = useState("");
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
          valor: armarValor(campos, valores, suelto),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        await onGuardado();
        onCerrar();
      } else {
        setError(d.error || "No pudimos guardar el registro.");
      }
    } catch {
      setError("No pudimos guardar el registro.");
    }
    setGuardando(false);
  }

  return (
    <Dialog onOpenChange={(abierto) => !abierto && onCerrar()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agregar registro</DialogTitle>
          <DialogDescription>
            La clave identifica al registro. Si ya existe una con ese nombre, se
            actualiza.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="registro-clave">Clave</Label>
            <Input
              id="registro-clave"
              onChange={(e) => setClave(e.target.value)}
              placeholder="REM-1204"
              value={clave}
            />
          </div>
          {campos.length === 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="registro-valor">Valor</Label>
              <textarea
                className="min-h-24 w-full rounded-md border bg-transparent px-3 py-2 text-sm"
                id="registro-valor"
                onChange={(e) => setSuelto(e.target.value)}
                placeholder='{"stock": 3}'
                value={suelto}
              />
              <p className="text-muted-foreground text-xs">
                Texto o JSON, hasta 16 KB. Esta base no tiene campos definidos.
              </p>
            </div>
          ) : (
            campos.map((campo) => (
              <div className="space-y-1.5" key={campo.name}>
                <Label htmlFor={`valor-${campo.name}`}>
                  {campo.name}
                  {campo.required ? " *" : ""}
                </Label>
                <ControlDeCampo
                  campo={campo}
                  onCambio={(v) => setValores({ ...valores, [campo.name]: v })}
                  valor={valores[campo.name] ?? ""}
                />
              </div>
            ))
          )}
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

export function BaseRegistros({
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
  const [borrando, setBorrando] = useState<Registro | null>(null);
  const [historial, setHistorial] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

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
        setError(d.error || "No pudimos borrar el registro.");
      }
    } catch {
      setError("No pudimos borrar el registro.");
    }
    setOcupado(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          {registros.length === 0
            ? "Todavía no hay registros."
            : `${registros.length} ${registros.length === 1 ? "registro" : "registros"}.`}
        </p>
        <Button onClick={() => setAgregando(true)}>Agregar registro</Button>
      </div>

      {error ? (
        <p className="text-error text-sm" role="alert">
          {error}
        </p>
      ) : null}

      {registros.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">clave</th>
                {campos.length > 0 ? (
                  campos.map((c) => (
                    <th className="px-3 py-2 font-medium" key={c.name}>
                      {c.name}
                    </th>
                  ))
                ) : (
                  <th className="px-3 py-2 font-medium">valor</th>
                )}
                <th className="px-3 py-2 font-medium">actualizado</th>
                <th className="w-10 px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {registros.map((registro) => (
                <tr key={registro.key}>
                  <td className="px-3 py-2 font-mono text-xs">
                    {registro.key}
                  </td>
                  {campos.length > 0 ? (
                    campos.map((c) => (
                      <td className="px-3 py-2" key={c.name}>
                        {mostrarValor(valorDeFila(registro, c))}
                      </td>
                    ))
                  ) : (
                    <td className="px-3 py-2">
                      {mostrarValor(registro.value)}
                    </td>
                  )}
                  <td className="px-3 py-2 text-muted-foreground text-xs">
                    {fechaCorta(registro.updatedAt)}
                  </td>
                  <td className="px-3 py-2">
                    <TooltipProvider>
                      <div className="flex justify-end gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              aria-label={`Historial del registro ${registro.key}`}
                              onClick={() => setHistorial(registro.key)}
                              size="icon"
                              variant="ghost"
                            >
                              <History className="size-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Ver el historial</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              aria-label={`Borrar el registro ${registro.key}`}
                              onClick={() => setBorrando(registro)}
                              size="icon"
                              variant="ghost"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Borrar el registro</TooltipContent>
                        </Tooltip>
                      </div>
                    </TooltipProvider>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {historial ? (
        <BaseHistorial
          baseId={baseId}
          clave={historial}
          onCerrar={() => setHistorial(null)}
        />
      ) : null}

      {agregando ? (
        <DialogoRegistro
          baseId={baseId}
          campos={campos}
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
            <DialogTitle>Borrar el registro {borrando?.key}</DialogTitle>
            <DialogDescription>
              Se borra el registro. La base y sus campos quedan como están. Esto
              no se puede deshacer.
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
