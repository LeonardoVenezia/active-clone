"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { FieldDef } from "@/lib/datos/fields";
import type { ResolvedNode, ResolvedPage } from "@/lib/render/resolve";

/**
 * Dibuja el plan resuelto de una página json-render.
 *
 * Este componente es el único lugar donde una especificación se vuelve
 * pantalla: no interpreta nada, no ejecuta código del agente y sólo dibuja los
 * tipos que produce lib/render/resolve.ts. Las acciones llaman a las rutas que
 * ya existen (/api/frontend/[id]/run|submit|action), que autorizan en servidor.
 */

const TH_CLASS =
  "px-2 py-2 font-medium text-muted-foreground text-xs uppercase tracking-wide";
const TD_CLASS = "px-2 py-2.5 align-top";
const INPUT_CLASS =
  "h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

const TONE_CLASS: Record<string, string> = {
  neutro: "border bg-muted/50 text-muted-foreground",
  exito: "border-success/40 bg-success/10 text-success-foreground",
  aviso: "border-warning/40 bg-warning/10 text-warning-foreground",
  error: "border-error/40 bg-error/10 text-error-foreground",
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
      <section className="rounded-xl border p-5">
        <h2 className="font-medium">{titulo ?? "Nuevo registro"}</h2>
        <p className="mt-1 text-muted-foreground text-sm">
          La colección todavía no tiene campos definidos: no hay formulario para
          mostrar.
        </p>
      </section>
    );
  }
  return (
    <form
      className="space-y-4 rounded-xl border p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (llamaWorkflow) {
          setEnviando(true);
          setResultado(null);
          const result = await onCall?.(values);
          setResultado(result ?? { ok: false, error: "No se pudo llamar." });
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
      <h2 className="font-medium">{titulo ?? "Nuevo registro"}</h2>
      {campos.map((campo) => (
        // biome-ignore lint/a11y/noLabelWithoutControl: el control va anidado dentro del label
        <label className="block space-y-1.5 text-sm" key={campo.name}>
          <span className="font-medium">
            {etiquetas.find((e) => e.campo === campo.name)?.etiqueta ??
              campo.name}
            {campo.required && <span className="text-error"> *</span>}
          </span>
          {campo.type === "booleano" ? (
            <select
              className={INPUT_CLASS}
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
            <input
              className={INPUT_CLASS}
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
        </label>
      ))}
      <Button
        className="bg-brand text-brand-foreground hover:bg-brand/90"
        disabled={busy || enviando}
        type="submit"
      >
        {textoBoton}
      </Button>
      {resultado && (
        <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
          <p className="font-medium">
            {resultado.ok ? "Resultado del workflow" : "El workflow falló"}
          </p>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs">
            {resultado.ok
              ? (JSON.stringify(resultado.salida ?? null, null, 2)?.slice(
                  0,
                  4000
                ) ?? "Sin salida.")
              : (resultado.error ?? "Error desconocido.")}
          </pre>
        </div>
      )}
    </form>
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
    return (
      <div className="rounded-xl border px-4 py-6 text-center text-muted-foreground text-sm">
        {node.vacio}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left text-sm">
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
  switch (node.tipo) {
    case "section":
      return (
        <section className="space-y-4">
          {node.titulo && (
            <h2 className="font-medium text-lg">{node.titulo}</h2>
          )}
          {node.hijos.map((child) => (
            <Node
              busy={busy}
              key={child.id}
              node={child}
              onAction={onAction}
              onCall={onCall}
              onRun={onRun}
              onSubmit={onSubmit}
            />
          ))}
        </section>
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
        <div className="rounded-xl border p-4">
          <p className="text-muted-foreground text-xs uppercase tracking-wide">
            {node.etiqueta}
          </p>
          <p className="mt-1 font-semibold text-2xl tabular-nums">
            {node.valor}
          </p>
        </div>
      );
    case "badge":
      return (
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs ${TONE_CLASS[node.tono] ?? TONE_CLASS.neutro}`}
        >
          {node.texto}
        </span>
      );
    case "divider":
      return <hr className="border-border" />;
    case "table":
      return <TableBlock busy={busy} node={node} onAction={onAction} />;
    case "list":
      return node.filas.length === 0 ? (
        <div className="rounded-xl border px-4 py-6 text-center text-muted-foreground text-sm">
          {node.vacio}
        </div>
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
          className={
            node.variante === "primario"
              ? "bg-brand text-brand-foreground hover:bg-brand/90"
              : undefined
          }
          disabled={!onRun || busy === "run"}
          onClick={() => onRun?.()}
          variant={node.variante === "primario" ? undefined : "outline"}
        >
          {busy === "run" ? "Ejecutando..." : node.texto}
        </Button>
      );
    default:
      return null;
  }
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
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-8">
      <header className="space-y-1">
        <h1 className="font-semibold text-2xl">{plan.titulo}</h1>
        {plan.subtitulo && (
          <p className="text-muted-foreground text-sm">{plan.subtitulo}</p>
        )}
      </header>
      {message && (
        <output className="block rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          {message}
        </output>
      )}
      {plan.nodos.map((node) => (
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
    </div>
  );
}
