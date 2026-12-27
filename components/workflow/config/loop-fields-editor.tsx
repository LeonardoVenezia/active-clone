"use client";

import { type ChangeEvent, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TemplateBadgeInput } from "@/components/ui/template-badge-input";
import type {
  AddStepRequest,
  LoopStepStatus,
} from "@/components/workflow/config/loop-steps-rows";
import { LoopStepsRows } from "@/components/workflow/config/loop-steps-rows";
import { type LoopStep, readLoopSteps } from "@/lib/loop-steps";

export type LoopFieldsEditorProps = {
  config: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  disabled?: boolean;
  labelFor?: (step: LoopStep) => string;
  chipFor?: (step: LoopStep) => string | null;
  statusFor?: (stepId: string) => LoopStepStatus | undefined;
  onRequestAddStep?: AddStepRequest;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string | null) => void;
};

const setKey = (
  config: Record<string, unknown>,
  key: string,
  value: string
): Record<string, unknown> => {
  const next = { ...config };
  if (value) {
    next[key] = value;
  } else {
    delete next[key];
  }
  return next;
};

/**
 * Panel del Loop: la lista que recorre, el máximo de ítems, el nombre del ítem
 * y los pasos. Es el reemplazo de la lista de solo lectura que había antes.
 */
export function LoopFieldsEditor({
  config,
  onChange,
  disabled = false,
  labelFor,
  chipFor,
  statusFor,
  onRequestAddStep,
  selectedStepId,
  onSelectStep,
}: LoopFieldsEditorProps) {
  // La selección de fila vive acá si el padre no la maneja. Se resetea sola si
  // el paso elegido deja de existir (se borró o el chat reescribió los pasos).
  const [ownSelected, setOwnSelected] = useState<string | null>(null);
  const selected = selectedStepId === undefined ? ownSelected : selectedStepId;
  const selectStep = onSelectStep ?? setOwnSelected;
  const steps = readLoopSteps(config);
  const alias = typeof config.as === "string" ? config.as.trim() : "";
  const hasNestedLoop = steps.some((s) => s.actionType === "Loop");
  const exists = (list: typeof steps, id: string): boolean =>
    list.some(
      (step) =>
        step.id === id ||
        (step.actionType === "Loop" && exists(readLoopSteps(step.config), id))
    );
  const validSelected = selected && exists(steps, selected) ? selected : null;
  const aliasMissing = hasNestedLoop && !alias;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="loop-source">Lista a recorrer</Label>
        <TemplateBadgeInput
          disabled={disabled}
          id="loop-source"
          onChange={(value) => onChange(setKey(config, "source", value))}
          placeholder="e.g., {{@search-orders:Search Orders.orders}}"
          value={(config?.source as string) || ""}
        />
        <p className="text-muted-foreground text-xs">
          Referenciá una lista de un paso anterior. Adentro, @item es el ítem y
          @index su posición.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="loop-max">Máximo de ítems (hasta 50)</Label>
        <Input
          disabled={disabled}
          id="loop-max"
          max={50}
          min={1}
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            onChange(setKey(config, "maxItems", event.target.value))
          }
          type="number"
          value={String(config?.maxItems ?? 50)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="loop-alias">Nombre del ítem</Label>
        <Input
          aria-invalid={aliasMissing}
          className={aliasMissing ? "border-red-500/60" : undefined}
          disabled={disabled}
          id="loop-alias"
          onChange={(event) =>
            onChange(setKey(config, "as", event.target.value))
          }
          placeholder="pedido"
          value={alias}
        />
        <p className="text-muted-foreground text-xs">
          Adentro se lee como {"{{@pedido:pedido.campo}}"}. @item y @index son
          siempre del Loop más interno.
        </p>
        {aliasMissing && (
          <p className="text-red-500 text-xs">
            Hace falta un nombre para que los pasos de adentro lean este ítem.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label>Pasos</Label>
        <LoopStepsRows
          chipFor={chipFor}
          config={config}
          depth={0}
          disabled={disabled}
          labelFor={labelFor}
          onChange={onChange}
          onRequestAddStep={onRequestAddStep}
          onSelectStep={selectStep}
          selectedStepId={validSelected}
          statusFor={statusFor}
        />
        <p className="text-muted-foreground text-xs">
          Los ítems que fallan se marcan y la corrida sigue con el siguiente. La
          salida incluye results, failed, count y failedCount.
        </p>
      </div>
    </div>
  );
}
