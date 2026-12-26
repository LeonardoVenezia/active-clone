"use client";

import { ChevronDown, ChevronUp, Repeat, TriangleAlert } from "lucide-react";
import { useState } from "react";

import {
  type AddStepRequest,
  type LoopStepStatus,
  LoopStepsRows,
} from "@/components/workflow/config/loop-steps-rows";
import {
  type LoopStep,
  loopWarnings,
  readLoopSteps,
} from "@/lib/loop-steps";
import { cn } from "@/lib/utils";

export type LoopNodeCardProps = {
  label: string;
  config: Record<string, unknown>;
  /** Estado de la corrida, el mismo que usa cualquier nodo del lienzo. */
  status?: LoopStepStatus;
  selected?: boolean;
  disabled?: boolean;
  /** Nombre visible de la lista que recorre (si el padre lo puede resolver). */
  sourceLabel?: string;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onChange?: (next: Record<string, unknown>) => void;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string | null) => void;
  labelFor?: (step: LoopStep) => string;
  chipFor?: (step: LoopStep) => string | null;
  statusFor?: (stepId: string) => LoopStepStatus | undefined;
  onRequestAddStep?: AddStepRequest;
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * La tarjeta del Loop en el lienzo: cerrada muestra el resumen y el contador de
 * avisos; abierta, los pasos como filas. No es un nodo nuevo de React Flow: es
 * el mismo nodo, más alto.
 */
export function LoopNodeCard({
  label,
  config,
  status = "idle",
  selected = false,
  disabled = false,
  sourceLabel,
  expanded: expandedProp,
  onToggleExpanded,
  onChange,
  selectedStepId,
  onSelectStep,
  labelFor,
  chipFor,
  statusFor,
  onRequestAddStep,
}: LoopNodeCardProps) {
  const [expandedLocal, setExpandedLocal] = useState(false);
  const expanded = expandedProp ?? expandedLocal;
  const toggle = () => {
    setExpandedLocal((v) => !v);
    onToggleExpanded?.();
  };

  const steps = readLoopSteps(config);
  const warnings = loopWarnings(config);
  const alias = typeof config.as === "string" ? config.as.trim() : "";
  const nestedLoops = steps.filter((s) => s.actionType === "Loop").length;

  return (
    <div
      className={cn(
        "w-[340px] overflow-hidden rounded-xl border bg-card text-card-foreground shadow-lg",
        selected ? "border-primary" : "border-border",
        status === "running" && "border-primary/70 ring-1 ring-primary/40",
        status === "success" && "border-emerald-500/50",
        status === "error" && "border-red-500/50"
      )}
    >
      <div className="flex items-start gap-2 px-3 pb-2 pt-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Repeat className="size-4 text-muted-foreground" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold leading-tight">
              {label || "Loop"}
            </span>
            {warnings.count > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-[1px] text-[10.5px] text-amber-500">
                <TriangleAlert className="size-2.5" />
                {plural(warnings.count, "aviso", "avisos")}
              </span>
            )}
          </div>
          <div className="mt-1 truncate text-[11px] text-muted-foreground">
            recorre {sourceLabel || "una lista sin elegir"} ·{" "}
            {plural(steps.length, "paso", "pasos")}
            {alias ? ` · alias ${alias}` : ""}
          </div>
          {nestedLoops > 0 && (
            <div className="truncate text-[11px] text-muted-foreground">
              {plural(nestedLoops, "Loop adentro", "Loops adentro")}
            </div>
          )}
        </div>
        <button
          aria-expanded={expanded}
          aria-label={expanded ? "Cerrar el Loop" : "Abrir el Loop"}
          className="rounded-md border border-border p-1 text-muted-foreground hover:text-foreground"
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
          type="button"
        >
          {expanded ? (
            <ChevronUp className="size-3.5" />
          ) : (
            <ChevronDown className="size-3.5" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="border-t border-border px-2 pb-2 pt-1.5">
          {onChange ? (
            <LoopStepsRows
              chipFor={chipFor}
              config={config}
              depth={0}
              disabled={disabled}
              labelFor={labelFor}
              onChange={onChange}
              onRequestAddStep={onRequestAddStep}
              onSelectStep={onSelectStep}
              selectedStepId={selectedStepId}
              statusFor={statusFor}
            />
          ) : (
            <p className="px-1 py-2 text-[11px] text-muted-foreground">
              Este Loop todavía no se puede editar acá.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
