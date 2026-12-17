/**
 * Un paso nuevo se agrega a mano en el lienzo, no sólo por el chat: el botón
 * "+" del tablero y el lienzo vacío usan el mismo cálculo de posición.
 */
import type { ReactFlowInstance } from "@xyflow/react";
import { nanoid } from "nanoid";
import type { WorkflowNode } from "./workflow-store";

// La tarjeta de acción mide 192x192 (w-48 h-48) y se deja aire alrededor.
const NODE_SIZE = 192;
const FREE_GAP = 40;
const SHIFT = 60;
const MAX_ATTEMPTS = 30;

/** Posición libre más cercana al centro del área visible, o null sin lienzo. */
export function nextStepPosition(
  rf: Pick<ReactFlowInstance, "screenToFlowPosition">,
  nodes: WorkflowNode[]
): { x: number; y: number } | null {
  const wrapper =
    typeof document === "undefined"
      ? null
      : document.querySelector(".react-flow");
  if (!wrapper) {
    return null;
  }
  const rect = wrapper.getBoundingClientRect();
  const center = rf.screenToFlowPosition({
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  });
  const position = { x: center.x - NODE_SIZE / 2, y: center.y - NODE_SIZE / 2 };
  let attempts = 0;
  while (
    attempts < MAX_ATTEMPTS &&
    nodes.some(
      (node) =>
        Math.abs(node.position.x - position.x) < NODE_SIZE + FREE_GAP &&
        Math.abs(node.position.y - position.y) < NODE_SIZE + FREE_GAP
    )
  ) {
    position.x += NODE_SIZE + SHIFT;
    attempts += 1;
  }
  return position;
}

/**
 * Primer paso de un workflow vacío: el disparador, marcado como placeholder
 * para que la persona elija cómo arranca (Manual, Webhook, horario) antes de
 * ejecutar. Un workflow necesita exactamente un disparador.
 */
export function firstTriggerNode(position: {
  x: number;
  y: number;
}): WorkflowNode {
  return {
    id: nanoid(),
    type: "trigger",
    position,
    data: {
      label: "",
      description: "",
      type: "trigger",
      config: { triggerType: "Manual", placeholder: true },
      status: "idle",
    },
  };
}

/** Paso de acción vacío: la acción se elige después, en Propiedades. */
export function newActionNode(position: {
  x: number;
  y: number;
}): WorkflowNode {
  return {
    id: nanoid(),
    type: "action",
    position,
    data: {
      label: "",
      description: "",
      type: "action",
      config: {},
      status: "idle",
    },
  };
}
