"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { AuthDialog } from "@/components/auth/dialog";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth-client";

type Proyecto = {
  id: string;
  nombre: string;
  organizacionId: string;
  organizacion: string;
  rol: string;
  porDefecto: boolean;
};

/**
 * Casa de la app para quien ya entró: sus proyectos. La empresa queda abajo
 * como grupo de personas y sólo se ve cuando hay que invitar a alguien o tocar
 * accesos. La home pública (landing) vive en app/page.tsx y es la que ve quien
 * no tiene sesión.
 */
export default function ProjectsDashboard() {
  const { data: session, isPending } = useSession();
  const [items, setItems] = useState<Proyecto[] | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const signedIn = !!session?.user && !session.user.isAnonymous;

  const cargar = useCallback(async () => {
    setError("");
    try {
      const r = await fetch("/api/projects");
      if (!r.ok) {
        throw new Error("No pudimos cargar tus proyectos.");
      }
      setItems((await r.json()) as Proyecto[]);
    } catch (e) {
      setError((e as Error).message);
      setItems([]);
    }
  }, []);

  useEffect(() => {
    document.title = "Proyectos | Active-clone";
    if (signedIn) {
      cargar();
    } else {
      setItems([]);
    }
  }, [signedIn, cargar]);

  return (
    <main className="pointer-events-auto fixed inset-0 z-20 flex flex-col bg-background">
      <AppHeader />
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <div>
            <h1 className="font-bold text-2xl">Tus proyectos</h1>
            <p className="mt-2 text-muted-foreground">
              Cada proyecto tiene sus workflows, sus datos y su página.
            </p>
          </div>
          {isPending && <output className="block">Cargando sesión…</output>}
          {!isPending && signedIn && (
            <>
              <form
                className="flex flex-wrap items-end gap-3 rounded-xl border p-5"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    const r = await fetch("/api/projects", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ name: name.trim() }),
                    });
                    if (!r.ok) {
                      const data = await r.json().catch(() => ({}));
                      throw new Error(
                        data.error || "No pudimos crear el proyecto."
                      );
                    }
                    setName("");
                    await cargar();
                  } catch (fallo) {
                    setError((fallo as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label className="flex min-w-0 flex-1 flex-col gap-2">
                  Nombre del proyecto nuevo
                  <input
                    className="rounded-md border bg-background p-2"
                    onChange={(e) => setName(e.target.value)}
                    required
                    value={name}
                  />
                </label>
                <Button disabled={busy || !name.trim()}>Crear proyecto</Button>
              </form>
              {error && <p role="alert">{error}</p>}
              {items === null && (
                <output className="block">Cargando proyectos…</output>
              )}
              {items !== null && items.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((p) => (
                    <article className="rounded-xl border p-5" key={p.id}>
                      <h2 className="break-words font-semibold text-lg">
                        {p.nombre}
                      </h2>
                      <p className="mt-2 text-muted-foreground text-sm">
                        Workflows, datos y página de este proyecto.
                      </p>
                      <div className="mt-5 flex flex-wrap items-center gap-3">
                        <Button asChild>
                          <Link href={`/projects/${encodeURIComponent(p.id)}`}>
                            Abrir proyecto
                          </Link>
                        </Button>
                        <details className="relative">
                          <summary
                            aria-label={`Opciones de ${p.nombre}`}
                            className="cursor-pointer rounded border px-3 py-2"
                          >
                            Opciones
                          </summary>
                          <div className="absolute right-0 z-10 mt-1 w-48 rounded border bg-background p-3 shadow">
                            <Link
                              className="underline"
                              href={`/org?empresa=${encodeURIComponent(p.organizacionId)}`}
                            >
                              Personas y accesos
                            </Link>
                          </div>
                        </details>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              {items !== null && items.length === 0 && (
                <p>Todavía no tenés proyectos. Creá el primero para empezar.</p>
              )}
              <section className="rounded-xl border p-5">
                <h2 className="font-semibold">Workflows existentes</h2>
                <p className="my-2 text-muted-foreground text-sm">
                  Los workflows personales o compartidos siguen accesibles.
                </p>
                <Link className="underline" href="/workflows">
                  Todos mis workflows
                </Link>
              </section>
            </>
          )}
          {!(isPending || signedIn) && (
            <div className="rounded-xl border p-6">
              <p className="mb-4">Ingresá para ver y crear proyectos.</p>
              <AuthDialog>
                <Button>Iniciar sesión</Button>
              </AuthDialog>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
