"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { Button } from "@/components/ui/button";

type Datos = {
  proyecto: {
    id: string;
    nombre: string;
    organizacionId: string;
    porDefecto: boolean;
    organizacion: string;
  };
  rol: string;
  workflows: { id: string; nombre: string; activo: boolean }[];
  colecciones: { coleccion: string; registros: number }[];
};

/**
 * La página de un proyecto: sólo lo que le pertenece. Los workflows y las
 * colecciones vienen filtrados por proyecto desde el servidor; acá no se
 * muestra nada de otros proyectos de la misma empresa.
 */
export default function Proyecto({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = use(params);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const r = await fetch(
          `/api/projects/${encodeURIComponent(projectId)}`
        );
        const data = await r.json().catch(() => ({}));
        if (!r.ok) {
          throw new Error(data.error || "No pudimos abrir el proyecto.");
        }
        if (activo) setDatos(data as Datos);
      } catch (e) {
        if (activo) setError((e as Error).message);
      }
    })();
    return () => {
      activo = false;
    };
  }, [projectId]);

  return (
    <main className="min-h-screen bg-background">
      <AppHeader />
      <div className="mx-auto w-full max-w-5xl space-y-8 p-4 sm:p-6">
        <div>
          <Link className="text-sm underline" href="/">
            ← Proyectos
          </Link>
          {error ? (
            <p className="mt-4" role="alert">
              {error}
            </p>
          ) : null}
          {!datos && !error ? (
            <p className="mt-4" role="status">
              Cargando proyecto…
            </p>
          ) : null}
          {datos ? (
            <>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold">
                    {datos.proyecto.nombre}
                  </h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {datos.proyecto.organizacion}
                    {datos.proyecto.porDefecto
                      ? " · proyecto por defecto"
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button asChild>
                    <Link
                      href={"/new-workflow?proyecto=" + encodeURIComponent(projectId)}
                    >
                      Nuevo workflow
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link
                      href={
                        "/org?empresa=" +
                        encodeURIComponent(datos.proyecto.organizacionId)
                      }
                    >
                      Personas y accesos
                    </Link>
                  </Button>
                </div>
              </div>

              <section className="mt-8">
                <h2 className="font-semibold">Workflows de este proyecto</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Lo que se crea acá queda en este proyecto. Los de otros
                  proyectos no aparecen.
                </p>
                {datos.workflows.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Todavía no tiene workflows. Creá el primero con “Nuevo
                    workflow”.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {datos.workflows.map((w) => (
                      <li
                        className="flex items-center justify-between rounded-xl border p-4"
                        key={w.id}
                      >
                        <div>
                          <p className="font-medium">{w.nombre}</p>
                          <p className="text-sm text-muted-foreground">
                            {w.activo ? "Activo" : "Pausado"}
                          </p>
                        </div>
                        <Link
                          className="underline"
                          href={"/workflows/" + encodeURIComponent(w.id)}
                        >
                          Abrir workflow
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="mt-8">
                <h2 className="font-semibold">Datos del proyecto</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Colecciones que usan los pasos de Datos de este proyecto.
                </p>
                {datos.colecciones.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Todavía no hay colecciones. La primera se crea cuando un
                    paso de Datos guarda un registro.
                  </p>
                ) : (
                  <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                    {datos.colecciones.map((c) => (
                      <li className="rounded-xl border p-4" key={c.coleccion}>
                        <p className="font-medium">{c.coleccion}</p>
                        <p className="text-sm text-muted-foreground">
                          {c.registros} registro(s)
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
