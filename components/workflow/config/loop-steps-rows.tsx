"use client";

import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  Repeat,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import type { ReactNode } from "react";

import {
  type LoopStep,
  addStep,
  duplicateStep,
  moveStep,
  readLoopSteps,
  removeStep,
  stepWarnings,
  writeLoopSteps,
} from "@/lib/loop-steps";
import { cn } from "@/lib/utils";

export type LoopStepStatus = "idle" | "running" | "success" | "error";

/**
 * Pide una acción para agregar un paso: el padre abre su selector de acciones y
 * llama a `insert` con la elegida. Así este componente no sabe de plugins.
 */
export type AddStepRequest = (
  insert: (actionType: string, stepConfig?: Record<string, unknown>) => void
) => void;

export type LoopStepsRowsProps = {
  /** Config del Loop (o de un Loop anidado): acá viven `steps`, `as` y `source`. */
  config: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  disabled?: boolean;
  /** 0 = el Loop del nodo; cada anidado suma uno. */
  depth?: number;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string | null) => void;
  /** Nombre visible de la acción (el padre lo resuelve con el registro de acciones). */
  labelFor?: (step: LoopStep) => string;
  /** Chip de la app (Tiendanube, Slack...). */
  chipFor?: (step: LoopStep) => string | null;
  /** Estado de la corrida para el paso, si hay una en curso. */
  statusFor?: (stepId: string) => LoopStepStatus | undefined;
  onRequestAddStep?: AddStepRequest;
};

const DOT: Record<LoopStepStatus, string> = {
  idle: "bg-muted-foreground/40",
  running: "bg-primary shadow-[0_0_0_3px] shadow-primary/20",
  success: "bg-emerald-500",
  error: "bg-red-500",
};

function StatusDot({ status }: { status?: LoopStepStatus }) {
  return (
    <span
      aria-hidden
      className={cn("size-[7px] shrink-0 rounded-full", DOT[status ?? "idle"])}
    />
  );
}

function RowButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      aria-label={label}
      className={cn(
        "rounded-md border border-border p-[3px] text-muted-foreground transition-colors",
        "hover:text-foreground hover:border-foreground/30",
        disabled && "cursor-not-allowed opacity-40 hover:text-muted-foreground"
      )}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        if (!disabled) onClick();
      }}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

/**
 * Filas de pasos de un Loop. No es el nodo del lienzo: es la lista que se dibuja
 * adentro de la tarjeta (y adentro de un Loop anidado, con un nivel más).
 */
export function LoopStepsRows({
  config,
  onChange,
  disabled = false,
  depth = 0,
  selectedStepId,
  onSelectStep,
  labelFor,
  chipFor,
  statusFor,
  onRequestAddStep,
}: LoopStepsRowsProps) {
  const steps = readLoopSteps(config);

  const requestAdd = () => {
    if (!onRequestAddStep || disabled) return;
    onRequestAddStep((actionType, stepConfig) => {
      onChange(addStep(config, actionType, stepConfig ?? {}).config);
    });
  };

  return (
    <div className={cn("space-y-1", depth > 0 && "mt-1")}>
      {steps.map((step, index) => {
        const warnings = stepWarnings(config, step.id, depth);
        const selected = selectedStepId === step.id;
        const status = statusFor?.(step.id);
        const isLoop = step.actionType === "Loop";
        const source =
          typeof step.config.source === "string" ? step.config.source : "";
        const alias = typeof step.config.as === "string" ? step.config.as : "";

        return (
          <div key={step.id}>
            <div
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5",
                "hover:bg-muted/40",
                selected && "bg-muted/60 ring-1 ring-border",
                status === "running" && "bg-primary/10 ring-1 ring-primary/50",
                warnings.messages.length > 0 && !selected && !status && "bg-amber-500/[0.06] ring-1 ring-amber-500/30"
              )}
              onClick={() => onSelectStep?.(selected ? null : step.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelectStep?.(selected ? null : step.id);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <span className="flex size-[18px] shrink-0 items-center justify-center rounded-[5px] bg-muted text-[10.5px] text-muted-foreground">
                {index + 1}
              </span>
              <StatusDot status={status} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs leading-4">
                  {labelFor ? labelFor(step) : step.label || step.actionType || "Paso sin acción"}
                </span>
                <span
                  className={cn(
                    "block text-[10.5px] leading-4 text-muted-foreground",
                    warnings.messages.length > 0 ? "line-clamp-2" : "truncate"
                  )}
                >
                  {warnings.messages[0] ??
                    (status === "running"
                      ? `${step.actionType || "Paso"} · corriendo`
                      : step.actionType || "Sin acción")}
                </span>
              </span>
              {warnings.nested > 0 && (
                <span className="shrink-0 rounded-full border border-amber-500/40 px-1.5 py-0.5 text-[10px] text-amber-500">
                  {warnings.nested === 1 ? "1 aviso adentro" : `${warnings.nested} avisos adentro`}
                </span>
              )}
              {chipFor?.(step) && !selected && (
                <span className="shrink-0 rounded-[5px] border border-border px-1.5 py-0.5 text-[9.5px] text-muted-foreground">
                  {chipFor(step)}
                </span>
              )}
              {warnings.messages.length > 0 && (
                <TriangleAlert className="size-3.5 shrink-0 text-amber-500" />
              )}
              {selected && !disabled && (
                <span className="flex shrink-0 items-center gap-0.5">
                  <RowButton
                    disabled={index === 0}
                    label="Mover arriba"
                    onClick={() => onChange(moveStep(config, step.id, "up").config)}
                  >
                    <ArrowUp className="size-3.5" />
                  </RowButton>
                  <RowButton
                    disabled={index === steps.length - 1}
                    label="Mover abajo"
                    onClick={() => onChange(moveStep(config, step.id, "down").config)}
                  >
                    <ArrowDown className="size-3.5" />
                  </RowButton>
                  <RowButton
                    label="Duplicar paso"
                    onClick={() => onChange(duplicateStep(config, step.id).config)}
                  >
                    <Copy className="size-3.5" />
                  </RowButton>
                  <RowButton
                    disabled={steps.length === 1}
                    label={steps.length === 1 ? "El Loop necesita al menos un paso" : "Borrar paso"}
                    onClick={() => {
                      const result = removeStep(config, step.id);
                      if (result.removed) {
                        onSelectStep?.(null);
                        onChange(result.config);
                      }
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </RowButton>
                </span>
              )}
            </div>

            {isLoop && (
              <div className="ml-6 mt-1 rounded-lg border border-border bg-muted/20 p-2">
                <div className="mb-1 flex items-center gap-2 px-1 text-[10.5px] text-muted-foreground">
                  <Repeat className="size-3" />
                  <span className="truncate">
                    Loop sobre {source || "una lista sin elegir"}
                    {alias ? ` · alias ${alias}` : ""}
                  </span>
                </div>
                <LoopStepsRows
                  config={step.config}
                  depth={depth + 1}
                  disabled={disabled}
                  labelFor={labelFor}
                  chipFor={chipFor}
                  onChange={(nextInner) => {
                    const next = readLoopSteps(config).map((s) =>
                      s.id === step.id ? { ...s, config: nextInner } : s
                    );
                    onChange(writeLoopSteps(config, next));
                  }}
                  onRequestAddStep={onRequestAddStep}
                  onSelectStep={onSelectStep}
                  selectedStepId={selectedStepId}
                  statusFor={statusFor}
                />
              </div>
            )}
          </div>
        );
      })}

      {onRequestAddStep && (
        <button
          className={cn(
            "mt-1 w-full rounded-lg border border-dashed border-border py-1.5 text-[11.5px] text-muted-foreground",
            "hover:border-foreground/30 hover:text-foreground",
            disabled && "cursor-not-allowed opacity-40 hover:border-border hover:text-muted-foreground"
          )}
          disabled={disabled}
          onClick={requestAdd}
          type="button"
        >
          <Plus className="mr-1 inline size-3" />
          Agregar paso
        </button>
      )}
    </div>
  );
}
