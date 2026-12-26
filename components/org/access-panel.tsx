"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

/**
 * Accesos por proyecto: quién de la empresa entra a qué proyecto.
 * El rol es de la empresa y no se toca acá; dueño y admin entran a todo.
 */

type Proyecto = { id: string; nombre: string; porDefecto: boolean };
type Persona = {
  userId: string;
  rol: string;
  nombre: string;
  email: string;
  entraATodos: boolean;
  proyectos: string[];
};

function rolLabel(rol: string): string {
  if (rol === "owner") {
    return "dueño";
  }
  if (rol === "admin") {
    return "admin";
  }
  return "worker";
}

export function AccessPanel({
  organizationId,
}: {
  organizationId: string | null;
}) {
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [gente, setGente] = useState<Persona[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState("");

  const cargar = useCallback(async () => {
    if (!organizationId) {
      return;
    }
    setCargando(true);
    setError("");
    try {
      const r = await fetch(
        `/api/org/access?organizationId=${encodeURIComponent(organizationId)}`
      );
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(data.error || "No pudimos cargar los accesos.");
      }
      setProyectos(data.proyectos ?? []);
      setGente(data.gente ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }, [organizationId]);

  useEffect(() => {
    cargar().catch(() => {
      // El error ya se muestra en pantalla; acá sólo se evita el unhandled.
    });
  }, [cargar]);

  const alternar = async (
    projectId: string,
    userId: string,
    permitir: boolean
  ) => {
    setGuardando(`${projectId}:${userId}`);
    try {
      const r = await fetch("/api/org/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, userId, allow: permitir }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(data.error || "No pudimos guardar el acceso.");
      }
      setGente((prev) =>
        prev.map((p) =>
          p.userId === userId
            ? {
                ...p,
                proyectos: permitir
                  ? [...new Set([...p.proyectos, projectId])]
                  : p.proyectos.filter((id) => id !== projectId),
              }
            : p
        )
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setGuardando("");
    }
  };

  if (!organizationId) {
    return null;
  }

  return (
    <section className="space-y-3 rounded-xl border p-5">
      <div>
        <h2 className="font-semibold">Accesos por proyecto</h2>
        <p className="mt-1 text-muted-foreground text-sm">
          El rol es de la empresa. Acá se elige a qué proyectos entra cada
          persona. El dueño y los admin entran a todos.
        </p>
      </div>
      {cargando ? <output className="block">Cargando accesos…</output> : null}
      {error ? <p role="alert">{error}</p> : null}
      {!(cargando || error) && proyectos.length <= 1 ? (
        <p className="text-muted-foreground text-sm">
          Esta empresa tiene un solo proyecto: todos sus miembros entran, no hay
          nada que tildar.
        </p>
      ) : null}
      {!(cargando || error) && proyectos.length > 1 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2 pr-4 font-medium">Persona</th>
                {proyectos.map((p) => (
                  <th className="py-2 pr-4 font-medium" key={p.id}>
                    {p.nombre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {gente.map((persona) => (
                <tr className="border-b last:border-0" key={persona.userId}>
                  <td className="py-2 pr-4">
                    <span className="font-medium">{persona.nombre}</span>
                    <span className="ml-2 text-muted-foreground">
                      {rolLabel(persona.rol)}
                    </span>
                  </td>
                  {proyectos.map((proyecto) => (
                    <td className="py-2 pr-4" key={proyecto.id}>
                      {persona.entraATodos ? (
                        <span className="text-muted-foreground">entra</span>
                      ) : (
                        <input
                          aria-label={`${persona.nombre} en ${proyecto.nombre}`}
                          checked={persona.proyectos.includes(proyecto.id)}
                          disabled={
                            guardando === `${proyecto.id}:${persona.userId}`
                          }
                          onChange={(e) =>
                            alternar(
                              proyecto.id,
                              persona.userId,
                              e.target.checked
                            )
                          }
                          type="checkbox"
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
