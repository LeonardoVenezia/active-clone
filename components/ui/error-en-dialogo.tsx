"use client";

import type { MensajeDeError } from "@/lib/errors/mensaje-de-accion";

/**
 * El motivo por el que falló una acción, adentro del diálogo donde la persona
 * la disparó. Se queda a la vista: no se cierra el diálogo como si nada.
 */
export function ErrorEnDialogo({ error }: { error: MensajeDeError }) {
  return (
    <div
      className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
      role="alert"
    >
      <p className="font-medium">{error.titulo}</p>
      <p className="mt-1 text-muted-foreground">{error.detalle}</p>
    </div>
  );
}
