import "server-only";

import { eq } from "drizzle-orm";

import { managementWorkflowScopes } from "@/lib/console/schema";
import { db } from "@/lib/db";
import { workflows } from "@/lib/db/schema";
import { generateId } from "@/lib/utils/id";

import { plantillaAWorkflow, type Plantilla } from "./formato";

/**
 * Crea un workflow a partir de una plantilla validada. Las conexiones quedan
 * vacías (la plantilla no trae ninguna) y el nombre no pisa uno existente.
 */
export async function crearWorkflowDesdePlantilla(args: {
  plantilla: Plantilla;
  userId: string;
  organizationId?: string | null;
}): Promise<{ id: string; nombre: string }> {
  const { nodos, edges } = plantillaAWorkflow(args.plantilla);

  const existentes = await db.query.workflows.findMany({
    where: eq(workflows.userId, args.userId),
  });
  const nombres = new Set(existentes.map((w) => w.name));
  let nombre = args.plantilla.nombre;
  let n = 2;
  while (nombres.has(nombre)) {
    nombre = `${args.plantilla.nombre} ${n}`;
    n += 1;
  }

  const id = generateId();
  await db.transaction(async (tx) => {
    await tx.insert(workflows).values({
      id,
      name: nombre,
      description: args.plantilla.descripcion,
      nodes: nodos as never,
      edges: edges as never,
      userId: args.userId,
    });
    if (args.organizationId) {
      await tx.insert(managementWorkflowScopes).values({
        workflowId: id,
        organizationId: args.organizationId,
        assignedBy: args.userId,
      });
    }
  });

  return { id, nombre };
}
