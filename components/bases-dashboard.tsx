"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/app-header";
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
 * Bases de datos de la empresa: se buscan y se agrupan por proyecto.
 *
 * Una empresa puede tener decenas de bases (una por colección que ya existía),
 * así que la pantalla no es una lista plana: buscador arriba y un grupo por
 * proyecto. No se filtra nada por nombre ni por prefijo: si una base existe, se
 * ve.
 */

type Base = {
  id: string;
  nombre: string;
  clave: string;
  proyectoId: string | null;
  proyecto: string;
  organizacion: string;
  registros: number;
};

type Proyecto = { id: string; nombre: string; organizacion: string };

export function BasesDashboard() {
  const [bases, setBases] = useState<Base[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [proyectoId, setProyectoId] = useState("");
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState("");

  const cargar = useCallback(async () => {
    try {
      const r = await fetch("/api/bases", { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setBases(d.bases ?? []);
        setProyectos(d.proyectos ?? []);
        setError("");
        if (!proyectoId && d.proyectos?.length) {
          setProyectoId(d.proyectos[0].id);
        }
      } else {
        setError(d.error || "No pudimos cargar las bases.");
      }
    } catch {
      setError("No pudimos cargar las bases.");
    } finally {
      setCargando(false);
    }
  }, [proyectoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const grupos = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const filtradas = q
      ? bases.filter((b) =>
          `${b.nombre} ${b.clave} ${b.proyecto} ${b.organizacion}`
            .toLowerCase()
            .includes(q)
        )
      : bases;
    const mapa = new Map<string, Base[]>();
    for (const base of filtradas) {
      const clave = `${base.organizacion} · ${base.proyecto}`;
      mapa.set(clave, [...(mapa.get(clave) ?? []), base]);
    }
    return [...mapa.entries()];
  }, [bases, busqueda]);

  async function crear() {
    setCreando(true);
    setAviso("");
    try {
      const r = await fetch("/api/bases", {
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
        setAviso(d.error || "No pudimos crear la base.");
      }
    } catch {
      setAviso("No pudimos crear la base.");
    }
    setCreando(false);
  }

  return (
    <main className="pointer-events-auto min-h-screen bg-background">
      <AppHeader />
      <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-bold text-2xl">Bases de datos</h1>
            <p className="text-muted-foreground text-sm">
              Los datos de la empresa, por proyecto. Un workflow o un frontend
              las usa por id.
            </p>
          </div>
          <Button
            disabled={proyectos.length === 0}
            onClick={() => setAbierto(true)}
          >
            Nueva base
          </Button>
        </div>

        <div className="max-w-sm">
          <Label className="sr-only" htmlFor="buscar-base">
            Buscar una base
          </Label>
          <Input
            id="buscar-base"
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, clave o proyecto"
            value={busqueda}
          />
        </div>

        {error ? (
          <p className="text-error text-sm" role="alert">
            {error}
          </p>
        ) : null}
        {cargando ? (
          <p className="text-muted-foreground text-sm">Cargando bases…</p>
        ) : null}
        {!(cargando || error) && bases.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Todavía no hay bases</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">
              Una base nace cuando un nodo Datos guarda algo por primera vez, o
              cuando la creás acá.
            </CardContent>
          </Card>
        ) : null}
        {!(cargando || error) && bases.length > 0 && grupos.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Ninguna base coincide con “{busqueda.trim()}”.
          </p>
        ) : null}

        {grupos.map(([grupo, filas]) => (
          <section className="space-y-2" key={grupo}>
            <h2 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
              {grupo}
            </h2>
            <Card className="gap-0 py-0">
              <ul className="divide-y">
                {filas.map((base) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    key={base.id}
                  >
                    <div>
                      <Link
                        className="font-medium text-sm underline-offset-4 hover:underline"
                        href={`/bases/${base.id}`}
                      >
                        {base.nombre}
                      </Link>
                      <p className="text-muted-foreground text-xs">
                        {base.clave}
                      </p>
                    </div>
                    <p className="text-muted-foreground text-xs tabular-nums">
                      {base.registros}{" "}
                      {base.registros === 1 ? "registro" : "registros"}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
      </div>

      <Dialog onOpenChange={setAbierto} open={abierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nueva base</DialogTitle>
            <DialogDescription>
              El nombre lo ves vos. La clave interna se arma sola y no se repite
              dentro de la empresa.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="base-nombre">Nombre</Label>
              <Input
                id="base-nombre"
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Productos"
                value={nombre}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="base-proyecto">Proyecto</Label>
              <select
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                id="base-proyecto"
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
              {creando ? "Creando…" : "Crear base"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
