"use client";

import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import type { FieldDef } from "@/lib/datos/fields";
import type { ResolvedNode, ResolvedPage } from "@/lib/render/resolve";

/**
 * Dibuja el plan resuelto de una página json-render con las piezas de shadcn
 * (Card, Alert, Badge, Input, Button).
 *
 * Este componente es el único lugar donde una especificación se vuelve
 * pantalla: no interpreta nada, no ejecuta código del agente y sólo dibuja los
 * tipos que produce lib/render/resolve.ts. Las acciones llaman a las rutas que
 * ya existen (/api/frontend/[id]/run|submit|action), que autorizan en servidor.
 */

const TH_CLASS =
  "px-3 py-2 text-left font-medium text-muted-foreground text-xs uppercase tracking-wide";
const TD_CLASS = "px-3 py-2.5 align-top";

const TONE_CLASS: Record<string, string> = {
  neutro: "border-border bg-muted text-muted-foreground",
  exito: "border-success/40 bg-success/10 text-success-foreground",
  aviso: "border-warning/40 bg-warning/10 text-warning-foreground",
  error: "border-error/40 bg-error/10 text-error-foreground",
};

const ALERT_CLASS: Record<string, string> = {
  nota: "",
  aviso: "border-warning/40 bg-warning/10",
  error: "border-error/40 bg-error/10",
};

/** Resultado de llamar al workflow desde la página. */
export type WorkflowCallResult = {
  ok: boolean;
  salida?: unknown;
  error?: string;
};

const inputTypeOf = (tipo: FieldDef["type"]) => {
  if (tipo === "numero") {
    return "number";
  }
  return tipo === "fecha" ? "date" : "text";
};

/** Estado vacío de una tabla o una lista: dice qué pasa, no lo deja en blanco. */
function Empty({ texto }: { texto: string }) {
  return (
    <div className="rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
      {texto}
    </div>
  );
}

function FormBlock({
  campos,
  etiquetas,
  titulo,
  busy,
  llamaWorkflow,
  onSubmit,
  onCall,
}: {
  campos: FieldDef[];
  etiquetas: { campo: string; etiqueta: string }[];
  titulo?: string;
  busy: boolean;
  llamaWorkflow: boolean;
  onSubmit?: (values: Record<string, string>) => Promise<boolean>;
  onCall?: (values: Record<string, string>) => Promise<WorkflowCallResult>;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState<WorkflowCallResult | null>(null);
  const [enviando, setEnviando] = useState(false);
  let textoBoton = llamaWorkflow ? "Ejecutar" : "Guardar";
  if (enviando) {
    textoBoton = "Ejecutando...";
  }
  if (campos.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{titulo ?? "Nuevo registro"}</CardTitle>
          <CardDescription>
            La colección todavía no tiene campos definidos: no hay formulario
            para mostrar.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{titulo ?? "Nuevo registro"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (llamaWorkflow) {
              setEnviando(true);
              setResultado(null);
              const result = await onCall?.(values);
              setResultado(
                result ?? { ok: false, error: "No se pudo llamar." }
              );
              setEnviando(false);
              if (result?.ok) {
                setValues({});
              }
              return;
            }
            if (await onSubmit?.(values)) {
              setValues({});
            }
          }}
        >
          {campos.map((campo) => {
            const id = `campo-${campo.name}`;
            const etiqueta =
              etiquetas.find((e) => e.campo === campo.name)?.etiqueta ??
              campo.name;
            return (
              <div className="space-y-1.5" key={campo.name}>
                <Label htmlFor={id}>
                  {etiqueta}
                  {campo.required && <span className="text-error"> *</span>}
                </Label>
                {campo.type === "booleano" ? (
                  <select
                    className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    id={id}
                    onChange={(e) =>
                      setValues({ ...values, [campo.name]: e.target.value })
                    }
                    value={values[campo.name] ?? ""}
                  >
                    <option value="">-</option>
                    <option value="true">Sí</option>
                    <option value="false">No</option>
                  </select>
                ) : (
                  <Input
                    id={id}
                    maxLength={campo.type === "texto" ? 1000 : undefined}
                    onChange={(e) =>
                      setValues({ ...values, [campo.name]: e.target.value })
                    }
                    required={campo.required}
                    step={campo.type === "numero" ? "any" : undefined}
                    type={inputTypeOf(campo.type)}
                    value={values[campo.name] ?? ""}
                  />
                )}
              </div>
            );
          })}
          <Button disabled={busy || enviando} type="submit">
            {textoBoton}
          </Button>
          {resultado && (
            <Alert
              className={resultado.ok ? "" : "border-error/40 bg-error/10"}
              variant={resultado.ok ? "default" : "destructive"}
            >
              <AlertTitle>
                {resultado.ok ? "Resultado del workflow" : "El workflow falló"}
              </AlertTitle>
              <AlertDescription>
                <pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs">
                  {resultado.ok
                    ? (JSON.stringify(resultado.salida ?? null, null, 2)?.slice(
                        0,
                        4000
                      ) ?? "Sin salida.")
                    : (resultado.error ?? "Error desconocido.")}
                </pre>
              </AlertDescription>
            </Alert>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function TableBlock({
  node,
  busy,
  onAction,
}: {
  node: Extract<ResolvedNode, { tipo: "table" }>;
  busy: string | null;
  onAction?: (key: string, accion: string) => void;
}) {
  if (node.filas.length === 0) {
    return <Empty texto={node.vacio} />;
  }
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/40">
            {node.columnas.map((c) => (
              <th className={TH_CLASS} key={c.campo}>
                {c.etiqueta}
              </th>
            ))}
            {node.acciones.length > 0 && <th className={TH_CLASS}>Acciones</th>}
          </tr>
        </thead>
        <tbody className="divide-y">
          {node.filas.map((fila) => (
            <tr
              className="align-top transition-colors hover:bg-muted/40"
              key={fila.clave}
            >
              {fila.celdas.map((celda, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: las celdas siguen el orden fijo de columnas
                <td className={TD_CLASS} key={i}>
                  {celda}
                </td>
              ))}
              {node.acciones.length > 0 && (
                <td className={TD_CLASS}>
                  <div className="flex flex-wrap items-start gap-1.5">
                    {node.acciones.map((accion) => {
                      const working = busy === `${fila.clave}:${accion.accion}`;
                      return (
                        <Button
                          className="h-7 px-2 text-xs"
                          disabled={!onAction || working}
                          key={accion.accion}
                          onClick={() => onAction?.(fila.clave, accion.accion)}
                          variant="outline"
                        >
                          {working ? "Aplicando..." : accion.texto}
                        </Button>
                      );
                    })}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: un tipo de componente por rama
function Node({
  node,
  busy,
  onSubmit,
  onRun,
  onAction,
  onCall,
}: {
  node: ResolvedNode;
  busy: string | null;
  onSubmit?: (values: Record<string, string>) => Promise<boolean>;
  onRun?: () => void;
  onAction?: (key: string, accion: string) => void;
  onCall?: (values: Record<string, string>) => Promise<WorkflowCallResult>;
}) {
  const children = (
    <NodeList
      busy={busy}
      nodes={node.tipo === "section" || node.tipo === "card" ? node.hijos : []}
      onAction={onAction}
      onCall={onCall}
      onRun={onRun}
      onSubmit={onSubmit}
    />
  );
  switch (node.tipo) {
    case "section":
      return (
        <section className="space-y-4">
          {node.titulo && (
            <h2 className="font-medium text-lg">{node.titulo}</h2>
          )}
          {children}
        </section>
      );
    case "card":
      return (
        <Card>
          {(node.titulo || node.descripcion) && (
            <CardHeader>
              {node.titulo && <CardTitle>{node.titulo}</CardTitle>}
              {node.descripcion && (
                <CardDescription>{node.descripcion}</CardDescription>
              )}
            </CardHeader>
          )}
          <CardContent className="space-y-4">{children}</CardContent>
        </Card>
      );
    case "alert":
      return (
        <Alert
          className={ALERT_CLASS[node.tono] ?? ""}
          variant={node.tono === "error" ? "destructive" : "default"}
        >
          <AlertTitle>{node.titulo ?? "Aviso"}</AlertTitle>
          <AlertDescription>{node.texto}</AlertDescription>
        </Alert>
      );
    case "heading":
      return node.nivel === "1" ? (
        <h2 className="font-semibold text-xl">{node.texto}</h2>
      ) : (
        <h3
          className={`font-medium ${node.nivel === "3" ? "text-sm" : "text-base"}`}
        >
          {node.texto}
        </h3>
      );
    case "text":
      return (
        <p className={node.tenue ? "text-muted-foreground text-sm" : "text-sm"}>
          {node.texto}
        </p>
      );
    case "stat":
      return (
        <Card className="gap-0 py-4">
          <CardContent className="px-4">
            <p className="text-muted-foreground text-xs uppercase tracking-wide">
              {node.etiqueta}
            </p>
            <p className="mt-1 font-semibold text-2xl tabular-nums">
              {node.valor}
            </p>
          </CardContent>
        </Card>
      );
    case "badge":
      return (
        <Badge
          className={TONE_CLASS[node.tono] ?? TONE_CLASS.neutro}
          variant="outline"
        >
          {node.texto}
        </Badge>
      );
    case "divider":
      return <Separator />;
    case "table":
      return <TableBlock busy={busy} node={node} onAction={onAction} />;
    case "list":
      return node.filas.length === 0 ? (
        <Empty texto={node.vacio} />
      ) : (
        <ul className="divide-y rounded-xl border">
          {node.filas.map((fila) => (
            <li className="px-4 py-3" key={fila.clave}>
              <p className="font-medium text-sm">{fila.titulo}</p>
              {fila.detalle && (
                <p className="text-muted-foreground text-xs">{fila.detalle}</p>
              )}
            </li>
          ))}
        </ul>
      );
    case "form":
      return (
        <FormBlock
          busy={busy === "form"}
          campos={node.campos}
          etiquetas={node.etiquetas}
          llamaWorkflow={node.llamaWorkflow}
          onCall={onCall}
          onSubmit={onSubmit}
          titulo={node.titulo}
        />
      );
    case "button":
      return (
        <Button
          disabled={!onRun || busy === "run"}
          onClick={() => onRun?.()}
          variant={node.variante === "primario" ? "default" : "outline"}
        >
          {busy === "run" ? "Ejecutando..." : node.texto}
        </Button>
      );
    default:
      return null;
  }
}

function NodeList({
  nodes,
  busy,
  onSubmit,
  onRun,
  onAction,
  onCall,
}: {
  nodes: ResolvedNode[];
  busy: string | null;
  onSubmit?: (values: Record<string, string>) => Promise<boolean>;
  onRun?: () => void;
  onAction?: (key: string, accion: string) => void;
  onCall?: (values: Record<string, string>) => Promise<WorkflowCallResult>;
}) {
  return (
    <>
      {nodes.map((node) => (
        <Node
          busy={busy}
          key={node.id}
          node={node}
          onAction={onAction}
          onCall={onCall}
          onRun={onRun}
          onSubmit={onSubmit}
        />
      ))}
    </>
  );
}

export function PageRenderer({
  plan,
  busy = null,
  message,
  onSubmit,
  onRun,
  onAction,
  onCall,
}: {
  plan: ResolvedPage;
  busy?: string | null;
  message?: string;
  onSubmit?: (values: Record<string, string>) => Promise<boolean>;
  onRun?: () => void;
  onAction?: (key: string, accion: string) => void;
  onCall?: (values: Record<string, string>) => Promise<WorkflowCallResult>;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <header className="space-y-1">
        <h1 className="font-semibold text-2xl">{plan.titulo}</h1>
        {plan.subtitulo && (
          <p className="text-muted-foreground text-sm">{plan.subtitulo}</p>
        )}
      </header>
      {message && (
        <Alert>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      <NodeList
        busy={busy}
        nodes={plan.nodos}
        onAction={onAction}
        onCall={onCall}
        onRun={onRun}
        onSubmit={onSubmit}
      />
    </div>
  );
}

/** Mientras la página carga: la forma de la página, no un hueco en blanco. */
export function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}

/** La página no pudo cargar: qué pasó y qué puede hacer la persona. */
export function PageError({
  mensaje,
  onRetry,
}: {
  mensaje?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
      <Alert variant="destructive">
        <AlertTitle>No pudimos mostrar esta página</AlertTitle>
        <AlertDescription>
          {mensaje?.trim()
            ? mensaje
            : "Puede ser un problema momentáneo. Probá de nuevo en un rato."}
        </AlertDescription>
      </Alert>
      {onRetry && (
        <Button onClick={onRetry} variant="outline">
          Reintentar
        </Button>
      )}
    </div>
  );
}
