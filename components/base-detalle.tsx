"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { BaseCampos } from "@/components/base-campos";
import { BaseConfiguracion } from "@/components/base-configuracion";
import { BaseRegistros } from "@/components/base-registros";
import type { RespuestaBase } from "@/components/base-tipos";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Una base: sus registros primero, y los campos en la otra solapa.
 *
 * Tres solapas y nada más: registros, campos y configuración (las claves y
 * valores que leen los workflows y los frontends). Esta pantalla no tiene
 * ajustes sueltos.
 */
export function BaseDetalle({ baseId }: { baseId: string }) {
  const [datos, setDatos] = useState<RespuestaBase | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(`/api/bases/${baseId}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setDatos(d as RespuestaBase);
        setError("");
      } else {
        setError(d.error || "No pudimos cargar la base.");
      }
    } catch {
      setError("No pudimos cargar la base.");
    } finally {
      setCargando(false);
    }
  }, [baseId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (cargando) {
    return (
      <main className="pointer-events-auto min-h-screen bg-background">
        <AppHeader />
        <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="pointer-events-auto min-h-screen bg-background">
        <AppHeader />
        <div className="mx-auto w-full max-w-5xl space-y-3 p-4 sm:p-6">
          <p className="text-error text-sm" role="alert">
            {error || "Esa base no existe o no tenés acceso."}
          </p>
          <Link className="text-sm underline" href="/bases">
            Volver a Bases de datos
          </Link>
        </div>
      </main>
    );
  }

  const campos = datos.fields ?? [];

  return (
    <main className="pointer-events-auto min-h-screen bg-background">
      <AppHeader />
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-6">
        <div className="space-y-1">
          <Link
            className="text-muted-foreground text-sm underline"
            href="/bases"
          >
            Bases de datos
          </Link>
          <h1 className="font-bold text-2xl">{datos.base.nombre}</h1>
          <p className="text-muted-foreground text-sm">
            {datos.base.proyecto ?? "Sin proyecto"} · clave{" "}
            <span className="font-mono text-xs">{datos.base.clave}</span>
          </p>
        </div>

        {datos.enabled ? null : (
          <p className="text-error text-sm" role="alert">
            Los datos todavía no están habilitados en esta instalación.
          </p>
        )}

        <Tabs defaultValue="registros">
          <TabsList>
            <TabsTrigger value="registros">Registros</TabsTrigger>
            <TabsTrigger value="campos">Campos</TabsTrigger>
            <TabsTrigger value="configuracion">Configuración</TabsTrigger>
          </TabsList>
          <TabsContent className="pt-2" value="registros">
            <BaseRegistros
              baseId={baseId}
              campos={campos}
              onCambio={cargar}
              registros={datos.records}
            />
          </TabsContent>
          <TabsContent className="pt-2" value="campos">
            <BaseCampos
              baseId={baseId}
              campos={campos}
              onGuardado={cargar}
              registros={datos.records}
            />
          </TabsContent>
          <TabsContent className="pt-2" value="configuracion">
            <BaseConfiguracion
              baseId={baseId}
              campos={campos}
              onCambio={cargar}
              registros={datos.records}
            />
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}
