"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * La pantalla que ve alguien que todavía no puede entrar a una página
 * publicada. Nunca un error crudo: dice de qué página se trata, quién la
 * publicó y qué puede hacer.
 */

export type PantallaDeAcceso = "clave" | "sesion" | "miembro" | "no-publicada";

export function PublicGate({
  pantalla,
  nombre,
  organizacion,
  slug,
}: {
  pantalla: PantallaDeAcceso;
  nombre?: string;
  organizacion?: string;
  slug?: string;
}) {
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar() {
    setEnviando(true);
    setError("");
    try {
      const r = await fetch(`/api/f/${encodeURIComponent(slug ?? "")}/acceso`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clave }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        window.location.reload();
        return;
      }
      setError(d.error || "La clave no es correcta.");
    } catch {
      setError("No pudimos comprobar la clave. Probá de nuevo.");
    }
    setEnviando(false);
  }

  if (pantalla === "no-publicada") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Esta página no está publicada</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-muted-foreground text-sm">
            <p>
              El link puede estar incompleto o la persona que la publicó la
              despublicó.
            </p>
            <p>Pedile el link nuevo a quien te la compartió.</p>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{nombre ?? "Página privada"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {pantalla === "clave" ? (
            <>
              <p className="text-muted-foreground">
                Esta página pide una clave para entrar. Pedísela a quien te
                compartió el link.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="clave-acceso">Clave</Label>
                <Input
                  autoComplete="current-password"
                  id="clave-acceso"
                  onChange={(e) => setClave(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && clave.trim() && !enviando) {
                      entrar();
                    }
                  }}
                  type="password"
                  value={clave}
                />
              </div>
              {error ? (
                <p className="text-error" role="alert">
                  {error}
                </p>
              ) : null}
              <Button disabled={enviando || !clave.trim()} onClick={entrar}>
                {enviando ? "Comprobando…" : "Entrar"}
              </Button>
            </>
          ) : null}
          {pantalla === "sesion" ? (
            <>
              <p className="text-muted-foreground">
                Esta página es sólo para el equipo de{" "}
                {organizacion ?? "la empresa"}. Iniciá sesión con tu cuenta para
                entrar.
              </p>
              <Button
                onClick={() => {
                  const volver = window.location.pathname;
                  window.location.href = `/login?redirect=${encodeURIComponent(volver)}`;
                }}
              >
                Iniciar sesión
              </Button>
            </>
          ) : null}
          {pantalla === "miembro" ? (
            <>
              <p className="text-muted-foreground">
                Entraste con tu cuenta, pero no pertenecés a{" "}
                {organizacion ?? "la empresa que publicó esta página"}.
              </p>
              <p className="text-muted-foreground">
                Pedile a un administrador de la empresa que te invite, y volvé a
                abrir este link.
              </p>
            </>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
