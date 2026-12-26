import "server-only";

import { eq } from "drizzle-orm";

import { managementWorkflowScopes } from "@/lib/console/schema";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { members, workflows } from "@/lib/db/schema";
import { generateId } from "@/lib/utils/id";

import { plantillaAWorkflow, type Plantilla } from "./formato";

/**
 * Empresa donde va a vivir el workflow. Las plantillas que guardan datos
 * (Datos) no corren sin empresa, así que el import la resuelve solo: la que
 * pidió el cliente, la activa, la primera del usuario, o una nueva.
 */
async function resolverEmpresa(
  userId: string,
  pedida?: string | null
): Promise<string | null> {
  if (pedida) {
    return pedida;
  }
  const primera = await db.query.members.findFirst({
    where: eq(members.userId, userId),
  });
  if (primera) {
    return primera.organizationId;
  }
  try {
    const creada = await auth.api.createOrganization({
      body: {
        name: "Mi empresa",
        slug: `mi-empresa-${userId.slice(0, 10).toLowerCase()}`,
        userId,
      },
    });
    return creada?.id ?? null;
  } catch (error) {
    console.error("No se pudo crear la empresa para la plantilla:", error);
    return null;
  }
}

/**
 * Crea un workflow a partir de una plantilla validada. Las conexiones quedan
 * vacías (la plantilla no trae ninguna) y el nombre no pisa uno existente.
 */
export async function crearWorkflowDesdePlantilla(args: {
  plantilla: Plantilla;
  userId: string;
  organizationId?: string | null;
}): Promise<{ id: string; nombre: string; organizationId: string | null }> {
  const { nodos, edges } = plantillaAWorkflow(args.plantilla);
  const organizationId = await resolverEmpresa(args.userId, args.organizationId ?? null);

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
    if (organizationId) {
      await tx.insert(managementWorkflowScopes).values({
        workflowId: id,
        organizationId,
        assignedBy: args.userId,
      });
    }
  });

  return { id, nombre, organizationId };
}
