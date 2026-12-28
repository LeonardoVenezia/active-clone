"use client";

import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";

/**
 * Elegir una base o un frontend existente desde la config del nodo.
 *
 * Los recursos son de la empresa, no del workflow: acá se elige uno por id y el
 * nodo guarda `baseId` (o `frontendId`). El nombre de la colección se sigue
 * guardando al lado, así un flujo viejo y uno nuevo se leen igual.
 */

type Base = {
  id: string;
  nombre: string;
  clave: string;
  proyecto: string;
  organizacion: string;
  registros: number;
};

type Frontend = {
  id: string;
  nombre: string;
  proyecto: string;
  organizacion: string;
  publicado: boolean;
};

const SELECT_CLASS =
  "h-9 w-full rounded-md border bg-transparent px-3 text-sm disabled:opacity-50";

let basesCache: Base[] | null = null;
let frontendsCache: Frontend[] | null = null;

async function traerBases(): Promise<Base[]> {
  if (basesCache) {
    return basesCache;
  }
  const r = await fetch("/api/bases", { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  basesCache = r.ok ? ((d.bases ?? []) as Base[]) : [];
  return basesCache;
}

async function traerFrontends(): Promise<Frontend[]> {
  if (frontendsCache) {
    return frontendsCache;
  }
  const r = await fetch("/api/frontends", { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  frontendsCache = r.ok ? ((d.frontends ?? []) as Frontend[]) : [];
  return frontendsCache;
}

/** Agrupa por empresa y proyecto para que una lista larga se pueda leer. */
function agrupar<T extends { organizacion: string; proyecto: string }>(
  filas: T[]
): [string, T[]][] {
  const mapa = new Map<string, T[]>();
  for (const fila of filas) {
    const grupo = `${fila.organizacion} · ${fila.proyecto}`;
    mapa.set(grupo, [...(mapa.get(grupo) ?? []), fila]);
  }
  return [...mapa.entries()];
}

export function BasePicker({
  config,
  disabled,
  onUpdateConfig,
}: {
  config?: Record<string, unknown>;
  disabled?: boolean;
  onUpdateConfig: (key: string, value: string) => void;
}) {
  const [bases, setBases] = useState<Base[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let activo = true;
    traerBases()
      .then((filas) => {
        if (activo) {
          setBases(filas);
        }
      })
      .finally(() => {
        if (activo) {
          setCargando(false);
        }
      });
    return () => {
      activo = false;
    };
  }, []);

  const actual = typeof config?.baseId === "string" ? config.baseId : "";

  return (
    <div className="space-y-2">
      <Label htmlFor="datos-base">Base de datos</Label>
      <select
        className={SELECT_CLASS}
        disabled={disabled || cargando}
        id="datos-base"
        onChange={(e) => {
          const base = bases.find((b) => b.id === e.target.value);
          // El id manda; el nombre de la colección se guarda igual para que el
          // nodo siga siendo legible y para el fallback de siempre.
          onUpdateConfig("baseId", base?.id ?? "");
          onUpdateConfig("collection", base?.clave ?? "");
        }}
        value={actual}
      >
        <option value="">
          {cargando ? "Cargando bases…" : "Sin base (usar el nombre de abajo)"}
        </option>
        {agrupar(bases).map(([grupo, filas]) => (
          <optgroup key={grupo} label={grupo}>
            {filas.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nombre} ({b.registros})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <p className="text-muted-foreground text-xs">
        La base se crea y se ve en Bases de datos. Si elegís una, el nodo usa su
        id y no su nombre.
      </p>
    </div>
  );
}

export function FrontendPicker({
  config,
  disabled,
  onUpdateConfig,
}: {
  config?: Record<string, unknown>;
  disabled?: boolean;
  onUpdateConfig: (key: string, value: string) => void;
}) {
  const [frontends, setFrontends] = useState<Frontend[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let activo = true;
    traerFrontends()
      .then((filas) => {
        if (activo) {
          setFrontends(filas);
        }
      })
      .finally(() => {
        if (activo) {
          setCargando(false);
        }
      });
    return () => {
      activo = false;
    };
  }, []);

  const actual =
    typeof config?.frontendId === "string" ? config.frontendId : "";

  return (
    <div className="space-y-2">
      <Label htmlFor="frontend-id">Página (frontend)</Label>
      <select
        className={SELECT_CLASS}
        disabled={disabled || cargando}
        id="frontend-id"
        onChange={(e) => onUpdateConfig("frontendId", e.target.value)}
        value={actual}
      >
        <option value="">
          {cargando
            ? "Cargando frontends…"
            : "Sin frontend (usar la página guardada en este nodo)"}
        </option>
        {agrupar(frontends).map(([grupo, filas]) => (
          <optgroup key={grupo} label={grupo}>
            {filas.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
                {f.publicado ? "" : " (sin publicar)"}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <p className="text-muted-foreground text-xs">
        La página se arma y se publica en Frontends. Si elegís una, el nodo usa
        esa página y su URL propia.
      </p>
    </div>
  );
}
