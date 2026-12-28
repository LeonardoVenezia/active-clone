"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/app-header";
import {
  type AccesoFrontend,
  type FrontendPublicable,
  PublicarFrontend,
} from "@/components/frontends-publish-dialog";
import { Badge } from "@/components/ui/badge";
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

/**
 * Frontends de la empresa: la página, su URL y quién entra.
 *
 * Igual que las bases, se buscan y se agrupan por proyecto. Publicar abre un
 * diálogo aparte (components/frontends-publish-dialog.tsx) para que esta
 * pantalla quede de lectura.
 */

type Frontend = FrontendPublicable & {
  proyecto: string;
  organizacion: string;
  publicadoEn: string | null;
};

type Proyecto = { id: string; nombre: string; organizacion: string };
type Flujo = { id: string; nombre: string; proyectoId: string | null };

const ACCESO: Record<AccesoFrontend, string> = {
  publico: "Público",
  clave: "Con clave",
  miembros: "Solo miembros",
};

export function FrontendsDashboard() {
  const [frontends, setFrontends] = useState<Frontend[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [flujos, setFlujos] = useState<Flujo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [proyectoId, setProyectoId] = useState("");
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [copiado, setCopiado] = useState("");
  const [editando, setEditando] = useState<FrontendPublicable | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch("/api/frontends", { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setFrontends(d.frontends ?? []);
        setProyectos(d.proyectos ?? []);
        setFlujos(d.flujos ?? []);
        setError("");
        if (!proyectoId && d.proyectos?.length) {
          setProyectoId(d.proyectos[0].id);
        }
      } else {
        setError(d.error || "No pudimos cargar los frontends.");
      }
    } catch {
      setError("No pudimos cargar los frontends.");
    } finally {
      setCargando(false);
    }
  }, [proyectoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const grupos = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const filtrados = q
      ? frontends.filter((f) =>
          `${f.nombre} ${f.proyecto} ${f.organizacion}`
            .toLowerCase()
            .includes(q)
        )
      : frontends;
    const mapa = new Map<string, Frontend[]>();
    for (const f of filtrados) {
      const clave = `${f.organizacion} · ${f.proyecto}`;
      mapa.set(clave, [...(mapa.get(clave) ?? []), f]);
    }
    return [...mapa.entries()];
  }, [frontends, busqueda]);

  async function crear() {
    setCreando(true);
    setAviso("");
    try {
      const r = await fetch("/api/frontends", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nombre, proyectoId }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setAbierto(false);
        setNombre("");
        await cargar();
      } else {
        setAviso(d.error || "No pudimos crear el frontend.");
      }
    } catch {
      setAviso("No pudimos crear el frontend.");
    }
    setCreando(false);
  }

  /** La URL completa: pegar la ruta sola en un chat no abre nada. */
  function urlDe(slug: string): string {
    return `${window.location.origin}/f/${slug}`;
  }

  async function copiar(slug: string) {
    const url = urlDe(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(slug);
      setTimeout(() => setCopiado(""), 2000);
    } catch {
      setCopiado("");
    }
  }

  return (
    <main className="pointer-events-auto min-h-screen bg-background">
      <AppHeader />
      <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-bold text-2xl">Frontends</h1>
            <p className="text-muted-foreground text-sm">
              Las páginas de la empresa, con su URL y quién puede entrar.
            </p>
          </div>
          <Button
            disabled={proyectos.length === 0}
            onClick={() => setAbierto(true)}
          >
            Nuevo frontend
          </Button>
        </div>

        <div className="max-w-sm">
          <Label className="sr-only" htmlFor="buscar-frontend">
            Buscar un frontend
          </Label>
          <Input
            id="buscar-frontend"
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o proyecto"
            value={busqueda}
          />
        </div>

        {error ? (
          <p className="text-error text-sm" role="alert">
            {error}
          </p>
        ) : null}
        {cargando ? (
          <p className="text-muted-foreground text-sm">Cargando frontends…</p>
        ) : null}
        {!(cargando || error) && frontends.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Todavía no hay frontends</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">
              Una página con identidad propia se crea acá y después se arma con
              el agente.
            </CardContent>
          </Card>
        ) : null}
        {!(cargando || error) && frontends.length > 0 && grupos.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Ningún frontend coincide con “{busqueda.trim()}”.
          </p>
        ) : null}

        {grupos.map(([grupo, filas]) => (
          <section className="space-y-2" key={grupo}>
            <h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
              {grupo}
            </h2>
            <Card className="gap-0 py-0">
              <ul className="divide-y">
                {filas.map((f) => (
                  <li className="space-y-1 px-4 py-3" key={f.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-sm">{f.nombre}</p>
                      <Badge variant="outline">{ACCESO[f.access]}</Badge>
                    </div>
                    {f.publicado && f.slug ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="text-muted-foreground text-xs">
                          {urlDe(f.slug)}
                        </code>
                        <Button
                          className="h-6 px-2 text-xs"
                          onClick={() => copiar(f.slug ?? "")}
                          variant="ghost"
                        >
                          {copiado === f.slug ? "Copiado" : "Copiar"}
                        </Button>
                        <Button
                          className="h-6 px-2 text-xs"
                          onClick={() => setEditando(f)}
                          variant="ghost"
                        >
                          Cambiar acceso
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-muted-foreground text-xs">
                          Sin publicar: todavía no tiene URL.
                        </p>
                        <Button
                          className="h-6 px-2 text-xs"
                          onClick={() => setEditando(f)}
                          variant="outline"
                        >
                          Publicar
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>

      <PublicarFrontend
        flujos={flujos}
        frontend={editando}
        onClose={() => setEditando(null)}
        onSaved={cargar}
      />

      <Dialog onOpenChange={setAbierto} open={abierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo frontend</DialogTitle>
            <DialogDescription>
              Nace sin publicar. La URL y el acceso se eligen al publicarlo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="frontend-nombre">Nombre</Label>
              <Input
                id="frontend-nombre"
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Panel de ventas"
                value={nombre}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="frontend-proyecto">Proyecto</Label>
              <select
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                id="frontend-proyecto"
                onChange={(e) => setProyectoId(e.target.value)}
                value={proyectoId}
              >
                {proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.organizacion} · {p.nombre}
                  </option>
                ))}
              </select>
            </div>
            {aviso ? (
              <p className="text-error text-sm" role="alert">
                {aviso}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button onClick={() => setAbierto(false)} variant="outline">
              Cancelar
            </Button>
            <Button disabled={creando || !nombre.trim()} onClick={crear}>
              {creando ? "Creando…" : "Crear frontend"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
