"use client";

import { Copy, Key, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  ALCANCE_AYUDA,
  ALCANCE_NOMBRE,
  ALCANCE_NOTA,
  ALCANCES,
  ALCANCES_POR_DEFECTO,
  type Alcance,
} from "@/lib/mcp/scopes";
import { ConfirmOverlay } from "./confirm-overlay";
import { Overlay } from "./overlay";
import { useOverlay } from "./overlay-provider";

type ApiKey = {
  id: string;
  name: string | null;
  keyPrefix: string;
  organizationId?: string | null;
  scopes?: string[];
  expiresAt?: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  key?: string;
};

type ApiKeysOverlayProps = {
  overlayId: string;
};

/**
 * Overlay for creating a new API key.
 * Pushed onto the stack from ApiKeysOverlay.
 */
function CreateApiKeyOverlay({
  overlayId,
  organizationId,
  onCreated,
}: {
  overlayId: string;
  organizationId?: string;
  onCreated: (key: ApiKey) => void;
}) {
  const { pop } = useOverlay();
  const [keyName, setKeyName] = useState("");
  const [proyectos, setProyectos] = useState<{ id: string; nombre: string }[]>(
    []
  );
  const [proyecto, setProyecto] = useState(organizationId ?? "");
  const [alcances, setAlcances] = useState<Alcance[]>(ALCANCES_POR_DEFECTO);
  const [vence, setVence] = useState("90");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (organizationId) {
      return;
    }
    let vivo = true;
    fetch("/api/api-keys?con=proyectos")
      .then((r) => (r.ok ? r.json() : []))
      .then((lista: { id: string; nombre: string }[]) => {
        if (!(vivo && Array.isArray(lista))) {
          return;
        }
        setProyectos(lista);
        if (lista.length === 1) {
          setProyecto(lista[0].id);
        }
      })
      .catch(() => {
        // Si falla la carga de proyectos, el overlay sigue mostrando el resto.
      });
    return () => {
      vivo = false;
    };
  }, [organizationId]);

  const alternar = (alcance: Alcance) =>
    setAlcances((prev) =>
      prev.includes(alcance)
        ? prev.filter((a) => a !== alcance)
        : [...prev, alcance]
    );

  const handleCreate = async () => {
    setCreating(true);
    try {
      const response = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: keyName || null,
          organizationId: proyecto || undefined,
          scopes: alcances,
          expiresInDays: vence === "nunca" ? undefined : Number(vence),
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "No se pudo crear la clave");
      }

      const newKey = await response.json();
      onCreated(newKey);
      toast.success("Clave creada");
      pop();
    } catch (error) {
      console.error("Failed to create API key:", error);
      toast.error(
        error instanceof Error ? error.message : "No se pudo crear la clave"
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <Overlay
      actions={[{ label: "Crear", onClick: handleCreate, loading: creating }]}
      className="max-h-[85vh]"
      overlayId={overlayId}
      title="Clave de agente"
    >
      <p className="mb-4 text-muted-foreground text-sm">
        Una clave deja que un agente externo (Claude Code u otro) trabaje sobre
        este proyecto. Elegí qué puede hacer y hasta cuándo vale.
      </p>
      <div className="space-y-4">
        {proyectos.length > 1 ? (
          <div className="space-y-2">
            <Label htmlFor="key-proyecto">Proyecto</Label>
            <select
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              id="key-proyecto"
              onChange={(e) => setProyecto(e.target.value)}
              value={proyecto}
            >
              <option value="">Elegí un proyecto</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {proyectos.length === 0 && !organizationId ? (
          <p className="text-muted-foreground text-xs">
            Solo el dueño o un admin del proyecto pueden crear claves. Pedísela
            a quien administra el proyecto.
          </p>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="key-name">Nombre (opcional)</Label>
          <Input
            id="key-name"
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="por ejemplo: claude-code"
            value={keyName}
          />
        </div>

        <div className="space-y-2">
          <Label>Qué puede hacer</Label>
          <div className="space-y-2 rounded-md border p-3">
            {ALCANCES.map((alcance) => (
              <label
                className="flex items-start gap-2 text-sm"
                htmlFor={`alcance-${alcance}`}
                key={alcance}
              >
                <input
                  checked={alcances.includes(alcance)}
                  className="mt-0.5"
                  id={`alcance-${alcance}`}
                  onChange={() => alternar(alcance)}
                  type="checkbox"
                />
                <span>
                  <span className="font-medium">{ALCANCE_NOMBRE[alcance]}</span>
                  <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                    {alcance}
                  </span>
                  <span className="block text-muted-foreground text-xs">
                    {ALCANCE_AYUDA[alcance]}
                  </span>
                  {ALCANCE_NOTA[alcance] ? (
                    <span className="mt-1 block text-xs">
                      {ALCANCE_NOTA[alcance]}
                    </span>
                  ) : null}
                </span>
              </label>
            ))}
          </div>
          <p className="text-muted-foreground text-xs">
            Si cerrás uno, el agente recibe un error que dice qué necesitaba y a
            quién pedírselo.
            <br />
            Lo demás sigue funcionando.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="key-expira">Vence</Label>
          <select
            className="h-9 w-full rounded-md border bg-background px-3 text-sm"
            id="key-expira"
            onChange={(e) => setVence(e.target.value)}
            value={vence}
          >
            <option value="1">Mañana</option>
            <option value="30">En 30 días</option>
            <option value="90">En 90 días</option>
            <option value="365">En un año</option>
            <option value="nunca">No vence</option>
          </select>
          <p className="text-muted-foreground text-xs">
            Cuando vence, la clave deja de entrar y el agente recibe el aviso
            con la fecha. Se reemplaza creando otra y borrando la vieja.
          </p>
        </div>
      </div>
    </Overlay>
  );
}

/**
 * Main API Keys management overlay.
 */
export function ApiKeysOverlay({ overlayId }: ApiKeysOverlayProps) {
  const { push, closeAll } = useOverlay();
  const [loading, setLoading] = useState(true);
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const loadApiKeys = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/api-keys");
      if (!response.ok) {
        throw new Error("Failed to load API keys");
      }
      const keys = await response.json();
      setApiKeys(keys);
    } catch (error) {
      console.error("Failed to load API keys:", error);
      toast.error("No se pudieron cargar las claves.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApiKeys();
  }, [loadApiKeys]);

  const handleKeyCreated = (newKey: ApiKey) => {
    setNewlyCreatedKey(newKey.key ?? null);
    setApiKeys((prev) => [newKey, ...prev]);
  };

  const handleDelete = async (keyId: string) => {
    setDeleting(keyId);
    try {
      const response = await fetch(`/api/api-keys/${keyId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete API key");
      }

      setApiKeys((prev) => prev.filter((k) => k.id !== keyId));
      setNewlyCreatedKey(null);
      toast.success(
        "Clave borrada. La próxima llamada con esa clave ya no entra."
      );
    } catch (error) {
      console.error("Failed to delete API key:", error);
      toast.error("No se pudo borrar la clave.");
    } finally {
      setDeleting(null);
    }
  };

  const openDeleteConfirm = (keyId: string) => {
    push(ConfirmOverlay, {
      title: "Borrar la clave",
      message:
        "La clave deja de entrar en la llamada siguiente. El agente recibe el aviso de que la clave ya no es válida. No se puede deshacer.",
      confirmLabel: "Borrar",
      confirmVariant: "destructive" as const,
      destructive: true,
      onConfirm: () => handleDelete(keyId),
    });
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copiada. Pegala en la configuración del agente.");
  };

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString("es-AR", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <Overlay
      actions={[
        {
          label: "Nueva clave",
          variant: "outline",
          onClick: () =>
            push(CreateApiKeyOverlay, { onCreated: handleKeyCreated }),
        },
        { label: "Listo", onClick: closeAll },
      ]}
      className="max-h-[85vh]"
      overlayId={overlayId}
      title="Claves de agente"
    >
      <p className="-mt-2 mb-4 text-muted-foreground text-sm">
        Una clave deja que un agente externo (Claude Code u otro) trabaje sobre
        este proyecto por MCP. Acá ves las que existen, cuándo vencen y podés
        revocarlas.
      </p>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Newly created key warning */}
          {newlyCreatedKey && (
            <div className="rounded-md border border-yellow-500/50 bg-yellow-500/10 p-3">
              <p className="mb-2 font-medium text-sm text-yellow-600 dark:text-yellow-400">
                Copiala ahora: no se vuelve a mostrar.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded bg-muted px-2 py-1 font-mono text-xs">
                  {newlyCreatedKey}
                </code>
                <Button
                  onClick={() => copyToClipboard(newlyCreatedKey)}
                  size="sm"
                  variant="outline"
                >
                  <Copy className="size-4" />
                </Button>
              </div>
              <Button
                className="mt-2"
                onClick={() => setNewlyCreatedKey(null)}
                size="sm"
                variant="ghost"
              >
                Cerrar
              </Button>
            </div>
          )}

          {/* API Keys list */}
          {apiKeys.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground text-sm">
              <Key className="mx-auto mb-2 size-8 opacity-50" />
              <p>Todavía no hay claves</p>
              <p className="text-xs">
                Creá una para que un agente externo trabaje sobre el proyecto.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {apiKeys.map((apiKey) => (
                <div
                  className="flex items-center justify-between rounded-md border p-3"
                  key={apiKey.id}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                        {apiKey.keyPrefix}...
                      </code>
                      {apiKey.name && (
                        <span className="truncate text-sm">{apiKey.name}</span>
                      )}
                    </div>
                    <p className="mt-1 text-muted-foreground text-xs">
                      Creada el {formatDate(apiKey.createdAt)}
                      {apiKey.expiresAt
                        ? ` · Vence el ${formatDate(apiKey.expiresAt)}`
                        : " · No vence"}
                      {apiKey.lastUsedAt &&
                        ` · Último uso ${formatDate(apiKey.lastUsedAt)}`}
                    </p>
                    {apiKey.scopes && apiKey.scopes.length > 0 && (
                      <p className="mt-1 text-muted-foreground text-xs">
                        {apiKey.scopes
                          .map((s) => ALCANCE_NOMBRE[s as Alcance] ?? s)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <Button
                    disabled={deleting === apiKey.id}
                    onClick={() => openDeleteConfirm(apiKey.id)}
                    size="sm"
                    variant="ghost"
                  >
                    {deleting === apiKey.id ? (
                      <Spinner className="size-4" />
                    ) : (
                      <Trash2 className="size-4 text-destructive" />
                    )}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Overlay>
  );
}
