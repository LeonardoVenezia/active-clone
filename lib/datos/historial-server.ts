import "server-only";

import { eq } from "drizzle-orm";
import type { CambioDeRegistro } from "@/lib/datos/historial";
import { db } from "@/lib/db";
import { dataRecordChanges, workflows } from "@/lib/db/schema";
import { generateId } from "@/lib/utils/id";

/**
 * Guardar el cambio en el historial de un registro.
 *
 * Lo usan la pantalla de Bases (con la persona que lo hizo) y el nodo Datos
 * (con el nombre del workflow). Si falla, el dato ya está guardado: se devuelve
 * false y el que llama decide qué decir. Nunca se pierde el dato por el
 * historial.
 */
export async function anotarCambio(args: {
  organizationId: string;
  collection: string;
  clave: string;
  actor: { id: string | null; etiqueta: string };
  cambio: CambioDeRegistro | null;
}): Promise<boolean> {
  if (!args.cambio) {
    return true;
  }
  try {
    await db.insert(dataRecordChanges).values({
      id: generateId(),
      organizationId: args.organizationId,
      collection: args.collection,
      recordKey: args.clave,
      action: args.cambio.accion,
      actorUserId: args.actor.id,
      actorLabel: args.actor.etiqueta,
      changes: args.cambio.cambios,
    });
    return true;
  } catch {
    return false;
  }
}

/** El nombre del workflow, para el historial. Null si no se puede leer. */
export async function nombreDeWorkflow(
  workflowId: string | undefined
): Promise<string | null> {
  if (!workflowId) {
    return null;
  }
  try {
    const [fila] = await db
      .select({ nombre: workflows.name })
      .from(workflows)
      .where(eq(workflows.id, workflowId))
      .limit(1);
    return fila?.nombre ?? null;
  } catch {
    return null;
  }
}
