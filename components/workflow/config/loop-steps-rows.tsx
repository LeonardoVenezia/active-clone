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
import { Input } from "@/components/ui/input";
import { TemplateBadgeInput } from "@/components/ui/template-badge-input";
import {
  addStep,
  duplicateStep,
  type LoopStep,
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
        "flex size-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors",
        "hover:border-foreground/30 hover:text-foreground",
        disabled && "cursor-not-allowed opacity-40 hover:text-muted-foreground"
      )}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        if (!disabled) {
          onClick();
        }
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
type LoopStepRowProps = {
  config: Record<string, unknown>;
  step: LoopStep;
  index: number;
  count: number;
  depth: number;
  selected: boolean;
  status?: LoopStepStatus;
  warnings: ReturnType<typeof stepWarnings>;
  disabled: boolean;
  labelFor?: (step: LoopStep) => string;
  chipFor?: (step: LoopStep) => string | null;
  onChange: (config: Record<string, unknown>) => void;
  onSelectStep?: (stepId: string | null) => void;
  onRequestAddStep?: LoopStepsRowsProps["onRequestAddStep"];
  selectedStepId?: string | null;
  statusFor?: (stepId: string) => LoopStepStatus | undefined;
};

/** Escribe una clave de la config de un paso; vacío borra la clave. */
function conPasoActualizado(
  config: Record<string, unknown>,
  stepId: string,
  key: string,
  value: string
): Record<string, unknown> {
  const next = readLoopSteps(config).map((s) => {
    if (s.id !== stepId) {
      return s;
    }
    const cfg = { ...s.config };
    if (value) {
      cfg[key] = value;
    } else {
      delete cfg[key];
    }
    return { ...s, config: cfg };
  });
  return writeLoopSteps(config, next);
}

/** Clases de la fila según selección, estado y avisos. */
function rowClass(
  selected: boolean,
  status: LoopStepStatus | undefined,
  hasWarnings: boolean
): string {
  return cn(
    "flex items-center gap-2 rounded-lg px-2 py-1.5",
    "hover:bg-muted/40",
    selected && "bg-muted/60 ring-1 ring-border",
    status === "running" && "bg-primary/10 ring-1 ring-primary/50",
    hasWarnings &&
      !selected &&
      !status &&
      "bg-amber-500/[0.06] ring-1 ring-amber-500/30"
  );
}

/** Segunda línea de la fila: el aviso, o qué está pasando, o la acción. */
function stepSubtitle(
  step: LoopStep,
  status: LoopStepStatus | undefined,
  warnings: ReturnType<typeof stepWarnings>
): string {
  if (warnings.messages[0]) {
    return warnings.messages[0];
  }
  if (status === "running") {
    return `${step.actionType || "Paso"} · corriendo`;
  }
  return step.actionType || "Sin acción";
}

/** Una fila de paso: se puede seleccionar, y adentro lleva sus propios botones. */
function LoopStepRow({
  config,
  step,
  index,
  count,
  depth,
  selected,
  status,
  warnings,
  disabled,
  labelFor,
  chipFor,
  onChange,
  onSelectStep,
  onRequestAddStep,
  selectedStepId,
  statusFor,
}: LoopStepRowProps) {
  const isLoop = step.actionType === "Loop";
  const source =
    typeof step.config.source === "string" ? step.config.source : "";
  const alias = typeof step.config.as === "string" ? step.config.as : "";
  const toggle = () => onSelectStep?.(selected ? null : step.id);

  return (
    <div key={step.id}>
      <div className={rowClass(selected, status, warnings.messages.length > 0)}>
        <button
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
          onClick={toggle}
          type="button"
        >
          <span className="flex size-[18px] shrink-0 items-center justify-center rounded-[5px] bg-muted text-[10.5px] text-muted-foreground">
            {index + 1}
          </span>
          <StatusDot status={status} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs leading-4">
              {labelFor
                ? labelFor(step)
                : step.label || step.actionType || "Paso sin acción"}
            </span>
            <span
              className={cn(
                "block text-[10.5px] text-muted-foreground leading-4",
                warnings.messages.length > 0 ? "line-clamp-2" : "truncate"
              )}
            >
              {stepSubtitle(step, status, warnings)}
            </span>
          </span>
          {warnings.nested > 0 && (
            <span className="shrink-0 rounded-full border border-amber-500/40 px-1.5 py-0.5 text-[10px] text-amber-500">
              {warnings.nested === 1
                ? "1 aviso adentro"
                : `${warnings.nested} avisos adentro`}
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
        </button>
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
              disabled={index === count - 1}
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
              disabled={count === 1}
              label={
                count === 1
                  ? "El Loop necesita al menos un paso"
                  : "Borrar paso"
              }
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
        <div className="nodrag mt-1 ml-6 rounded-lg border border-border bg-muted/20 p-2">
          <div className="mb-1 flex items-center gap-2 px-1 text-[10.5px] text-muted-foreground">
            <Repeat className="size-3 shrink-0" />
            <span className="truncate">Loop de adentro</span>
          </div>
          {/* El Loop anidado se configura acá: su lista y su nombre de ítem. */}
          <div className="mb-1 space-y-1 px-1">
            <TemplateBadgeInput
              disabled={disabled}
              id={`loop-source-${step.id}`}
              onChange={(value) =>
                onChange(conPasoActualizado(config, step.id, "source", value))
              }
              placeholder="Lista a recorrer, p. ej. {{@item:Item.items}}"
              value={source}
            />
            <Input
              disabled={disabled}
              id={`loop-alias-${step.id}`}
              onChange={(event) =>
                onChange(
                  conPasoActualizado(config, step.id, "as", event.target.value)
                )
              }
              placeholder="Nombre del ítem (p. ej. item)"
              value={alias}
            />
          </div>
          <LoopStepsRows
            chipFor={chipFor}
            config={step.config}
            depth={depth + 1}
            disabled={disabled}
            labelFor={labelFor}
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
}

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
    if (!onRequestAddStep || disabled) {
      return;
    }
    onRequestAddStep((actionType, stepConfig) => {
      onChange(addStep(config, actionType, stepConfig ?? {}).config);
    });
  };

  return (
    <div className={cn("space-y-1", depth > 0 && "mt-1")}>
      {steps.map((step, index) => (
        <LoopStepRow
          chipFor={chipFor}
          config={config}
          count={steps.length}
          depth={depth}
          disabled={disabled}
          index={index}
          key={step.id}
          labelFor={labelFor}
          onChange={onChange}
          onRequestAddStep={onRequestAddStep}
          onSelectStep={onSelectStep}
          selected={selectedStepId === step.id}
          status={statusFor?.(step.id)}
          step={step}
          warnings={stepWarnings(config, step.id, depth)}
        />
      ))}

      {onRequestAddStep && (
        <button
          className={cn(
            "mt-1 w-full rounded-lg border border-border border-dashed py-1.5 text-[11.5px] text-muted-foreground",
            "hover:border-foreground/30 hover:text-foreground",
            disabled &&
              "cursor-not-allowed opacity-40 hover:border-border hover:text-muted-foreground"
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
