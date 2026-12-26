/**
 * Proyecto de prueba para la superficie MCP: tres workflows sin integraciones y
 * datos ficticios. Idempotente: si el workflow ya existe en el proyecto, no lo
 * duplica; si la colección ya tiene el registro, no lo pisa.
 *
 * Uso (contra la base del preview, nunca contra producción):
 *   DATABASE_URL=... pnpm tsx scripts/seed-mcp-demo.ts --org prueba-mcp --owner lvenezia@awg.la
 *
 * No crea usuarios: la persona tiene que existir y entrar una vez a la app. Si
 * no existe la empresa, la crea con ese slug y suma a la persona como dueña.
 */

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { managementWorkflowScopes } from "@/lib/console/schema";
import { DATOS_LIMITS, datosDefineFields, datosSave } from "@/lib/datos/core";
import { pgDatosRepo } from "@/lib/datos/repo";
import { db } from "@/lib/db";
import { members, organizations, users, workflows } from "@/lib/db/schema";
import { generateId } from "@/lib/utils/id";

const args = process.argv.slice(2);
const valor = (bandera: string, porDefecto = ""): string => {
  const i = args.indexOf(`--${bandera}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};

const slug = valor("org", "prueba-mcp");
const emailDuenio = valor("owner", process.env.MCP_DEMO_OWNER ?? "");

const disparador = (label = "Ejecutar manualmente") => ({
  id: randomUUID(),
  type: "trigger",
  position: { x: 0, y: 0 },
  data: {
    label,
    description: "",
    type: "trigger",
    config: { triggerType: "Manual" },
    status: "idle",
  },
});

const pasoDatos = (
  label: string,
  config: Record<string, unknown>,
  y: number
) => ({
  id: randomUUID(),
  type: "action",
  position: { x: 0, y },
  data: {
    label,
    description: "",
    type: "action",
    config: { actionType: "Datos", ...config },
    status: "idle",
  },
});

const conectar = (source: string, target: string) => ({
  id: randomUUID(),
  source,
  target,
});

/** Tres workflows que un agente puede correr: sólo disparador Manual y Datos. */
function workflowsDeEjemplo() {
  const alta = [
    disparador(),
    pasoDatos(
      "Guardar producto",
      {
        operation: "saveIfAbsent",
        collection: "productos",
        key: "{{@trigger.sku}}",
        value: {
          sku: "{{@trigger.sku}}",
          nombre: "{{@trigger.nombre}}",
          stock: "{{@trigger.stock}}",
          estado: "ok",
        },
      },
      160
    ),
  ];
  const reposicion = [
    disparador(),
    pasoDatos(
      "Sumar al stock",
      {
        operation: "add",
        collection: "productos",
        key: "{{@trigger.sku}}",
        field: "stock",
        amount: "{{@trigger.cantidad}}",
        startAtZero: true,
      },
      160
    ),
  ];
  const listado = [
    disparador(),
    pasoDatos(
      "Listar productos",
      {
        operation: "list",
        collection: "productos",
        limit: 50,
      },
      160
    ),
  ];
  return [
    {
      nombre: "Cargar producto",
      nodos: alta,
      aristas: [conectar(alta[0].id, alta[1].id)],
    },
    {
      nombre: "Reponer stock",
      nodos: reposicion,
      aristas: [conectar(reposicion[0].id, reposicion[1].id)],
    },
    {
      nombre: "Ver productos",
      nodos: listado,
      aristas: [conectar(listado[0].id, listado[1].id)],
    },
  ];
}

const PRODUCTOS = [
  { sku: "DEMO-001", nombre: "Yerba 1 kg", stock: 12, estado: "ok" },
  { sku: "DEMO-002", nombre: "Mate de madera", stock: 3, estado: "ok" },
  { sku: "DEMO-003", nombre: "Termo 1 L", stock: 0, estado: "reponer" },
];

async function main() {
  if (!emailDuenio) {
    console.error(
      "Falta --owner <email>. Es la persona que va a ver el proyecto de prueba."
    );
    process.exit(1);
  }
  const [usuario] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(users.email, emailDuenio))
    .limit(1);
  if (!usuario) {
    console.error(
      `No existe un usuario con ${emailDuenio}. Entrá una vez a la app con ese mail y volvé a correr el script.`
    );
    process.exit(1);
  }

  let [empresa] = await db
    .select({ id: organizations.id, nombre: organizations.name })
    .from(organizations)
    .where(eq(organizations.slug, slug))
    .limit(1);
  if (empresa) {
    console.log(`Empresa existente: ${slug} (${empresa.id}).`);
  } else {
    const id = generateId();
    await db.insert(organizations).values({
      id,
      name: "Prueba MCP",
      slug,
      createdAt: new Date(),
    });
    empresa = { id, nombre: "Prueba MCP" };
    console.log(`Empresa creada: ${slug} (${id}).`);
  }

  const [miembro] = await db
    .select({ id: members.id })
    .from(members)
    .where(
      and(
        eq(members.organizationId, empresa.id),
        eq(members.userId, usuario.id)
      )
    )
    .limit(1);
  if (!miembro) {
    await db.insert(members).values({
      id: generateId(),
      organizationId: empresa.id,
      userId: usuario.id,
      role: "owner",
      createdAt: new Date(),
    });
    console.log(`Sumado ${emailDuenio} como dueño de la empresa.`);
  }

  for (const ejemplo of workflowsDeEjemplo()) {
    const [existente] = await db
      .select({ id: workflows.id })
      .from(workflows)
      .innerJoin(
        managementWorkflowScopes,
        eq(managementWorkflowScopes.workflowId, workflows.id)
      )
      .where(
        and(
          eq(managementWorkflowScopes.organizationId, empresa.id),
          eq(workflows.name, ejemplo.nombre)
        )
      )
      .limit(1);
    if (existente) {
      console.log(`Workflow ya estaba: ${ejemplo.nombre} (${existente.id}).`);
      continue;
    }
    const id = generateId();
    await db.transaction(async (tx) => {
      await tx.insert(workflows).values({
        id,
        name: ejemplo.nombre,
        nodes: ejemplo.nodos,
        edges: ejemplo.aristas,
        userId: usuario.id,
      });
      await tx.insert(managementWorkflowScopes).values({
        workflowId: id,
        organizationId: empresa.id,
        assignedBy: usuario.id,
      });
    });
    console.log(`Workflow creado: ${ejemplo.nombre} (${id}).`);
  }

  await datosDefineFields(
    pgDatosRepo,
    empresa.id,
    {
      collection: "productos",
      fields: "sku:texto:obligatorio, nombre:texto, stock:numero, estado:texto",
    },
    true
  );
  for (const producto of PRODUCTOS) {
    await datosSave(
      pgDatosRepo,
      empresa.id,
      { collection: "productos", key: producto.sku, value: producto },
      true
    );
  }
  console.log(
    `Datos: colección productos con ${PRODUCTOS.length} registros ficticios (máximo ${DATOS_LIMITS.maxRecordsPerCollection}).`
  );
  console.log(
    "Listo. Los tres workflows quedan como borradores: activalos desde la app si querés."
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Falló el seed:", error);
    process.exit(1);
  });
